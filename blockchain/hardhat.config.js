import { configVariable, defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    educational: {
      type: "http",
      url: configVariable("EDUCATIONAL_RPC_URL"),
      accounts: [
        configVariable("EDUCATIONAL_OWNER_PRIVATE_KEY"),
        configVariable("EDUCATIONAL_ISSUER_PRIVATE_KEY"),
      ],
    },
    localhost: {
      type: "http",
      url: process.env.RPC_URL ?? "http://127.0.0.1:8545",
      chainId: Number(process.env.CHAIN_ID ?? 31337),
    },
  },
  test: {
    mocha: {
      timeout: 40_000,
    },
  },
});
