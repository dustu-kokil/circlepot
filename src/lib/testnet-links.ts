export const testnetPassphrase = "Test SDF Network ; September 2015";

export function testnetTransactionUrl(hash: string) {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

export function testnetAccountUrl(address: string) {
  return `https://stellar.expert/explorer/testnet/account/${address}`;
}
