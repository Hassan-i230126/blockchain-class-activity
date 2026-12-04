// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {TaskBounty} from "../contracts/TaskBounty.sol";

contract TaskBountyTest is Test {
    TaskBounty bounty;
    address poster = makeAddr("poster");
    address worker = makeAddr("worker");
    address other = makeAddr("other");

    function setUp() public {
        vm.warp(1_000_000);
        bounty = new TaskBounty();
        vm.deal(poster, 10 ether);
        vm.deal(other, 10 ether);
    }

    function testFuzz_CreateAndApprovePaysExactReward(uint96 rawReward, uint32 duration) public {
        uint256 reward = bound(rawReward, 1, 5 ether);
        uint64 deadline = uint64(block.timestamp + bound(duration, 60, 30 days));

        vm.prank(poster);
        uint256 taskId = bounty.createTask{value: reward}("Fuzz task", "Complete task", deadline);

        vm.prank(worker);
        uint256 subId = bounty.submitWork(taskId, "https://github.com/org/repo/pull/1");

        uint256 beforeBal = worker.balance;
        vm.prank(poster);
        bounty.approveSubmission(taskId, subId);

        assertEq(worker.balance - beforeBal, reward);
        assertEq(uint256(bounty.getTask(taskId).status), uint256(TaskBounty.TaskStatus.Completed));
    }

    function testFuzz_CancelAfterDeadlineRefundsPoster(uint96 rawReward, uint32 duration) public {
        uint256 reward = bound(rawReward, 1, 5 ether);
        uint64 deadline = uint64(block.timestamp + bound(duration, 60, 30 days));

        vm.prank(poster);
        uint256 taskId = bounty.createTask{value: reward}("Expired task", "Details", deadline);

        vm.warp(deadline);
        uint256 beforeBal = poster.balance;
        vm.prank(poster);
        bounty.cancelAndRefund(taskId);

        assertEq(poster.balance - beforeBal, reward);
        assertEq(uint256(bounty.getTask(taskId).status), uint256(TaskBounty.TaskStatus.Cancelled));
    }
}
