@echo off
cd /d "%~dp0"
npx.cmd hardhat node > hardhat-node.log 2> hardhat-node.err.log
