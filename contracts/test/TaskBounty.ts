import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

describe("TaskBounty", function () {
  const ONE_DAY = 86_400;
  const REWARD = ethers.parseEther("0.1");

  async function deployFixture() {
    const [poster, worker1, worker2, outsider] = await ethers.getSigners();
    const bounty = await ethers.deployContract("TaskBounty");
    const now = await networkHelpers.time.latest();
    const deadline = now + ONE_DAY;
    await bounty.connect(poster).createTask("Build landing page", "Create a responsive landing page in React", deadline, { value: REWARD });
    return { bounty, poster, worker1, worker2, outsider, deadline };
  }

  it("creates a task, emits TaskCreated, and locks the ETH reward", async function () {
    const { bounty, poster, deadline } = await networkHelpers.loadFixture(deployFixture);
    const task = await bounty.getTask(1);
    expect(task.id).to.equal(1n);
    expect(task.poster).to.equal(poster.address);
    expect(task.title).to.equal("Build landing page");
    expect(task.reward).to.equal(REWARD);
    expect(task.deadline).to.equal(BigInt(deadline));
    expect(task.status).to.equal(0n); // Open

    const nextDeadline = deadline + ONE_DAY;
    await expect(bounty.connect(poster).createTask("Write docs", "Document API endpoints", nextDeadline, { value: REWARD }))
      .to.emit(bounty, "TaskCreated")
      .withArgs(2n, poster.address, "Write docs", "Document API endpoints", REWARD, BigInt(nextDeadline));
  });

  it("allows workers to submit work and emits WorkSubmitted", async function () {
    const { bounty, worker1, worker2 } = await networkHelpers.loadFixture(deployFixture);
    await expect(bounty.connect(worker1).submitWork(1, "https://github.com/example/pr/1"))
      .to.emit(bounty, "WorkSubmitted")
      .withArgs(1n, 1n, worker1.address, "https://github.com/example/pr/1");

    await expect(bounty.connect(worker2).submitWork(1, "https://github.com/example/pr/2"))
      .to.emit(bounty, "WorkSubmitted")
      .withArgs(1n, 2n, worker2.address, "https://github.com/example/pr/2");

    const subs = await bounty.getSubmissions(1);
    expect(subs).to.have.lengthOf(2);
    expect(subs[0].worker).to.equal(worker1.address);
    expect(subs[1].worker).to.equal(worker2.address);
  });

  it("allows the poster to approve a submission and transfers the ETH reward", async function () {
    const { bounty, poster, worker1 } = await networkHelpers.loadFixture(deployFixture);
    await bounty.connect(worker1).submitWork(1, "https://github.com/example/pr/1");

    await expect(bounty.connect(poster).approveSubmission(1, 1))
      .to.emit(bounty, "TaskApproved")
      .withArgs(1n, 1n, worker1.address, REWARD);

    const task = await bounty.getTask(1);
    expect(task.status).to.equal(1n); // Completed
    expect(task.winner).to.equal(worker1.address);
    expect(task.winningSubmissionId).to.equal(1n);
    expect(task.reward).to.equal(0n);
  });

  it("transfers exact ether from contract to winner on approval", async function () {
    const { bounty, poster, worker1 } = await networkHelpers.loadFixture(deployFixture);
    await bounty.connect(worker1).submitWork(1, "https://github.com/example/pr/1");

    await expect(bounty.connect(poster).approveSubmission(1, 1)).to.changeEtherBalances(
      ethers,
      [bounty, worker1],
      [-REWARD, REWARD],
    );
  });

  it("allows the poster to cancel and claim a refund after the deadline passes", async function () {
    const { bounty, poster } = await networkHelpers.loadFixture(deployFixture);
    await networkHelpers.time.increase(ONE_DAY + 1);

    await expect(bounty.connect(poster).cancelAndRefund(1))
      .to.emit(bounty, "TaskCancelled")
      .withArgs(1n, poster.address, REWARD);

    const task = await bounty.getTask(1);
    expect(task.status).to.equal(2n); // Cancelled
    expect(task.reward).to.equal(0n);
  });

  it("refunds exact ether from contract to poster on cancellation", async function () {
    const { bounty, poster } = await networkHelpers.loadFixture(deployFixture);
    await networkHelpers.time.increase(ONE_DAY + 1);

    await expect(bounty.connect(poster).cancelAndRefund(1)).to.changeEtherBalances(
      ethers,
      [bounty, poster],
      [-REWARD, REWARD],
    );
  });

  it("reverts when creating a task with invalid title, description, zero reward, or past deadline", async function () {
    const { bounty, poster, deadline } = await networkHelpers.loadFixture(deployFixture);
    await expect(bounty.connect(poster).createTask("", "desc", deadline, { value: REWARD })).to.be.revertedWithCustomError(
      bounty,
      "InvalidTitle",
    );
    await expect(bounty.connect(poster).createTask("title", "", deadline, { value: REWARD })).to.be.revertedWithCustomError(
      bounty,
      "InvalidDescription",
    );
    await expect(bounty.connect(poster).createTask("title", "desc", deadline, { value: 0n })).to.be.revertedWithCustomError(
      bounty,
      "ZeroReward",
    );
    const now = await networkHelpers.time.latest();
    await expect(bounty.connect(poster).createTask("title", "desc", now - 10, { value: REWARD })).to.be.revertedWithCustomError(
      bounty,
      "InvalidDeadline",
    );
  });

  it("reverts if the poster tries to submit work to their own task", async function () {
    const { bounty, poster } = await networkHelpers.loadFixture(deployFixture);
    await expect(bounty.connect(poster).submitWork(1, "https://self.example")).to.be.revertedWithCustomError(
      bounty,
      "PosterCannotSubmit",
    );
  });

  it("reverts if a worker submits twice for the same task", async function () {
    const { bounty, worker1 } = await networkHelpers.loadFixture(deployFixture);
    await bounty.connect(worker1).submitWork(1, "https://github.com/example/1");
    await expect(bounty.connect(worker1).submitWork(1, "https://github.com/example/2"))
      .to.be.revertedWithCustomError(bounty, "AlreadySubmitted")
      .withArgs(1n, worker1.address);
  });

  it("reverts if submitting work after the deadline or on a closed task", async function () {
    const { bounty, poster, worker1, worker2 } = await networkHelpers.loadFixture(deployFixture);
    await bounty.connect(worker1).submitWork(1, "https://github.com/example/1");
    await bounty.connect(poster).approveSubmission(1, 1);

    await expect(bounty.connect(worker2).submitWork(1, "https://github.com/example/2"))
      .to.be.revertedWithCustomError(bounty, "TaskNotOpen")
      .withArgs(1n);

    const now = await networkHelpers.time.latest();
    await bounty.connect(poster).createTask("Second task", "Details", now + 100, { value: REWARD });
    await networkHelpers.time.increase(101);
    await expect(bounty.connect(worker1).submitWork(2, "https://late.example"))
      .to.be.revertedWithCustomError(bounty, "DeadlinePassed")
      .withArgs(2n);
  });

  it("reverts if a non-poster tries to approve or cancel a task", async function () {
    const { bounty, worker1, outsider } = await networkHelpers.loadFixture(deployFixture);
    await bounty.connect(worker1).submitWork(1, "https://github.com/example/1");

    await expect(bounty.connect(outsider).approveSubmission(1, 1))
      .to.be.revertedWithCustomError(bounty, "NotTaskPoster")
      .withArgs(1n, outsider.address);

    await networkHelpers.time.increase(ONE_DAY + 1);
    await expect(bounty.connect(outsider).cancelAndRefund(1))
      .to.be.revertedWithCustomError(bounty, "NotTaskPoster")
      .withArgs(1n, outsider.address);
  });

  it("reverts if cancelling before the deadline or approving an invalid submission", async function () {
    const { bounty, poster } = await networkHelpers.loadFixture(deployFixture);
    await expect(bounty.connect(poster).cancelAndRefund(1))
      .to.be.revertedWithCustomError(bounty, "DeadlineNotReached")
      .withArgs(1n);

    await expect(bounty.connect(poster).approveSubmission(1, 99))
      .to.be.revertedWithCustomError(bounty, "SubmissionNotFound")
      .withArgs(1n, 99n);
  });

  it("reverts for unknown task ids", async function () {
    const { bounty, worker1 } = await networkHelpers.loadFixture(deployFixture);
    await expect(bounty.connect(worker1).submitWork(999, "https://none.example"))
      .to.be.revertedWithCustomError(bounty, "TaskNotFound")
      .withArgs(999n);
  });
});
