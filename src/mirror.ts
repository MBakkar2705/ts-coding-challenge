// Lecture des soldes via le Mirror Node du testnet Hedera.
//
// Pourquoi ce fichier : AccountBalanceQuery (requête envoyée aux nœuds de
// consensus) a été supprimée par Hedera avec la version v0.77 des nœuds (2026).
// Hedera recommande désormais de lire les soldes sur le Mirror Node, une API
// REST publique et gratuite sur le testnet.
//
// Attention : le Mirror Node recopie les données validées par le réseau avec
// quelques secondes de retard. Juste après une transaction, il peut encore
// renvoyer l'ancien solde : d'où la fonction waitForTokenBalance.

const MIRROR_NODE_URL = "https://testnet.mirrornode.hedera.com/api/v1";

// 1 HBAR = 100 000 000 tinybars
const TINYBARS_PER_HBAR = 100000000;

// Forme utile de la réponse de GET /balances?account.id=...
interface BalancesResponse {
  balances: { account: string; balance: number }[];
}

// Forme utile de la réponse de GET /accounts/{id}/tokens?token.id=...
interface AccountTokensResponse {
  tokens: { token_id: string; balance: number }[];
}

// Appelle une route du Mirror Node et renvoie la réponse JSON.
async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${MIRROR_NODE_URL}${path}`);
  if (!response.ok) {
    throw new Error(`Mirror Node : HTTP ${response.status} pour ${path}`);
  }
  return (await response.json()) as T;
}

// Solde HBAR d'un compte, exprimé en HBAR (le Mirror Node le donne en tinybars).
export async function getHbarBalance(accountId: string): Promise<number> {
  const data = await getJson<BalancesResponse>(`/balances?account.id=${accountId}`);
  const entry = data.balances[0];
  if (!entry) {
    throw new Error(`Mirror Node : compte ${accountId} introuvable`);
  }
  return entry.balance / TINYBARS_PER_HBAR;
}

// Solde d'un token pour un compte, dans la plus petite unité du token
// (même unité qu'AccountBalanceQuery). Renvoie undefined si le compte
// n'est pas associé au token.
export async function getTokenBalance(accountId: string, tokenId: string): Promise<number | undefined> {
  const data = await getJson<AccountTokensResponse>(`/accounts/${accountId}/tokens?token.id=${tokenId}`);
  return data.tokens[0]?.balance;
}

// Relit le solde d'un token chaque seconde jusqu'à ce que la condition soit
// vraie, pendant 10 secondes au maximum (chaque étape Cucumber a 20 secondes).
// Renvoie la dernière valeur lue : c'est l'assertion de l'étape qui décide
// ensuite si le test passe ou échoue.
export async function waitForTokenBalance(
  accountId: string,
  tokenId: string,
  isExpected: (balance: number | undefined) => boolean,
  timeoutMs = 10000,
): Promise<number | undefined> {
  const deadline = Date.now() + timeoutMs;
  let balance = await getTokenBalance(accountId, tokenId);
  while (!isExpected(balance) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    balance = await getTokenBalance(accountId, tokenId);
  }
  return balance;
}
