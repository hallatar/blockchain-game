// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @deprecated Unused: Chain Walker uses Waku P2P for multiplayer presence (no gas). Kept for reference only.
/// @notice Minimal on-chain presence for Chain Walker. No off-chain DB: clients read `playerCount` + `getPlayer`.
contract ChainWalkerPresence {
    struct P {
        uint64 blockIndex;
        uint64 ts;
    }

    mapping(address => P) public pos;
    address[] public addrs;
    mapping(address => bool) public registered;

    event Presence(address indexed player, uint256 blockIndex, uint256 timestamp);

    function updatePresence(uint256 blockIndex) external {
        require(blockIndex < 1_000_000, "idx");
        if (!registered[msg.sender]) {
            registered[msg.sender] = true;
            addrs.push(msg.sender);
        }
        pos[msg.sender] = P(uint64(blockIndex), uint64(block.timestamp));
        emit Presence(msg.sender, blockIndex, block.timestamp);
    }

    function playerCount() external view returns (uint256) {
        return addrs.length;
    }

    function getPlayer(uint256 i) external view returns (address, uint256, uint256) {
        address a = addrs[i];
        P memory p = pos[a];
        return (a, uint256(p.blockIndex), uint256(p.ts));
    }
}
