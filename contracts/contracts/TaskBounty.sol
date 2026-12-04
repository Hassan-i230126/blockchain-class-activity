// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title TaskBounty - Decentralized ETH bounties with deadlines and refunds.
/// @notice Posters lock an ETH reward and set a deadline. Workers submit proof of completion.
///         The poster approves a submission to release the reward, or cancels and reclaims the
///         ETH after the deadline passes without an approved winner.
contract TaskBounty {
    enum TaskStatus {
        Open,
        Completed,
        Cancelled
    }

    struct Task {
        uint256 id;
        address poster;
        string title;
        string description;
        uint256 reward;
        uint64 deadline;
        TaskStatus status;
        address winner;
        uint256 winningSubmissionId;
        uint256 submissionCount;
    }

    struct Submission {
        uint256 id;
        uint256 taskId;
        address worker;
        string proofUrl;
        uint64 submittedAt;
        bool approved;
    }

    uint256 public taskCount;
    mapping(uint256 => Task) private _tasks;
    mapping(uint256 => Submission[]) private _submissions;
    mapping(uint256 => mapping(address => bool)) public hasSubmitted;

    event TaskCreated(
        uint256 indexed taskId,
        address indexed poster,
        string title,
        string description,
        uint256 reward,
        uint64 deadline
    );
    event WorkSubmitted(
        uint256 indexed taskId,
        uint256 indexed submissionId,
        address indexed worker,
        string proofUrl
    );
    event TaskApproved(
        uint256 indexed taskId,
        uint256 indexed submissionId,
        address indexed winner,
        uint256 reward
    );
    event TaskCancelled(
        uint256 indexed taskId,
        address indexed poster,
        uint256 refundedAmount
    );

    error InvalidTitle();
    error InvalidDescription();
    error ZeroReward();
    error InvalidDeadline();
    error TaskNotFound(uint256 taskId);
    error TaskNotOpen(uint256 taskId);
    error DeadlinePassed(uint256 taskId);
    error DeadlineNotReached(uint256 taskId);
    error PosterCannotSubmit();
    error InvalidSubmission();
    error AlreadySubmitted(uint256 taskId, address worker);
    error SubmissionNotFound(uint256 taskId, uint256 submissionId);
    error NotTaskPoster(uint256 taskId, address caller);
    error TransferFailed();

    /// @notice Post a new task funded with an ETH bounty and a submission deadline.
    function createTask(
        string calldata title,
        string calldata description,
        uint64 deadline
    ) external payable returns (uint256 taskId) {
        uint256 titleLen = bytes(title).length;
        if (titleLen == 0 || titleLen > 120) revert InvalidTitle();

        uint256 descLen = bytes(description).length;
        if (descLen == 0 || descLen > 1000) revert InvalidDescription();

        if (msg.value == 0) revert ZeroReward();
        if (deadline <= block.timestamp) revert InvalidDeadline();

        taskId = ++taskCount;
        _tasks[taskId] = Task({
            id: taskId,
            poster: msg.sender,
            title: title,
            description: description,
            reward: msg.value,
            deadline: deadline,
            status: TaskStatus.Open,
            winner: address(0),
            winningSubmissionId: 0,
            submissionCount: 0
        });

        emit TaskCreated(taskId, msg.sender, title, description, msg.value, deadline);
    }

    /// @notice Submit work (proof link or summary) for an open task before its deadline.
    function submitWork(uint256 taskId, string calldata proofUrl) external returns (uint256 submissionId) {
        Task storage t = _getTask(taskId);
        if (t.status != TaskStatus.Open) revert TaskNotOpen(taskId);
        if (block.timestamp >= t.deadline) revert DeadlinePassed(taskId);
        if (msg.sender == t.poster) revert PosterCannotSubmit();
        if (hasSubmitted[taskId][msg.sender]) revert AlreadySubmitted(taskId, msg.sender);

        uint256 proofLen = bytes(proofUrl).length;
        if (proofLen == 0 || proofLen > 300) revert InvalidSubmission();

        hasSubmitted[taskId][msg.sender] = true;
        submissionId = ++t.submissionCount;
        _submissions[taskId].push(
            Submission({
                id: submissionId,
                taskId: taskId,
                worker: msg.sender,
                proofUrl: proofUrl,
                submittedAt: uint64(block.timestamp),
                approved: false
            })
        );

        emit WorkSubmitted(taskId, submissionId, msg.sender, proofUrl);
    }

    /// @notice Approve a submission and release the escrowed ETH reward to the worker.
    function approveSubmission(uint256 taskId, uint256 submissionId) external {
        Task storage t = _getTask(taskId);
        if (msg.sender != t.poster) revert NotTaskPoster(taskId, msg.sender);
        if (t.status != TaskStatus.Open) revert TaskNotOpen(taskId);
        if (submissionId == 0 || submissionId > _submissions[taskId].length) {
            revert SubmissionNotFound(taskId, submissionId);
        }

        Submission storage s = _submissions[taskId][submissionId - 1];
        uint256 payout = t.reward;

        // Effects before interaction (re-entrancy safe)
        t.status = TaskStatus.Completed;
        t.reward = 0;
        t.winner = s.worker;
        t.winningSubmissionId = submissionId;
        s.approved = true;

        emit TaskApproved(taskId, submissionId, s.worker, payout);

        (bool ok, ) = s.worker.call{value: payout}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Cancel an uncompleted task after its deadline and refund the ETH bounty to the poster.
    function cancelAndRefund(uint256 taskId) external {
        Task storage t = _getTask(taskId);
        if (msg.sender != t.poster) revert NotTaskPoster(taskId, msg.sender);
        if (t.status != TaskStatus.Open) revert TaskNotOpen(taskId);
        if (block.timestamp < t.deadline) revert DeadlineNotReached(taskId);

        uint256 refund = t.reward;

        // Effects before interaction (re-entrancy safe)
        t.status = TaskStatus.Cancelled;
        t.reward = 0;

        emit TaskCancelled(taskId, t.poster, refund);

        (bool ok, ) = t.poster.call{value: refund}("");
        if (!ok) revert TransferFailed();
    }

    // ------------------------------------------------------------------ views

    function getTask(uint256 taskId) external view returns (Task memory) {
        return _getTask(taskId);
    }

    function getSubmissions(uint256 taskId) external view returns (Submission[] memory) {
        _getTask(taskId);
        return _submissions[taskId];
    }

    function getSubmission(uint256 taskId, uint256 submissionId) external view returns (Submission memory) {
        _getTask(taskId);
        if (submissionId == 0 || submissionId > _submissions[taskId].length) {
            revert SubmissionNotFound(taskId, submissionId);
        }
        return _submissions[taskId][submissionId - 1];
    }

    function _getTask(uint256 taskId) private view returns (Task storage t) {
        t = _tasks[taskId];
        if (t.poster == address(0)) revert TaskNotFound(taskId);
    }
}
