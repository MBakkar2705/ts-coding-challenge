import { Given, Then, When } from "@cucumber/cucumber";
import { accounts } from "../../src/config";
// AccountBalanceQuery retirée de l'import : supprimée par Hedera (nœuds v0.77, 2026), remplacée par le Mirror Node.
import { AccountId, Client, PrivateKey, Status } from "@hashgraph/sdk";
import { getHbarBalance, getTokenBalance, waitForTokenBalance } from "../../src/mirror"; // Soldes lus sur le Mirror Node

import { TokenCreateTransaction } from "@hashgraph/sdk";
import { TokenInfoQuery } from "@hashgraph/sdk";
import { TokenMintTransaction } from "@hashgraph/sdk";
import { TransferTransaction } from "@hashgraph/sdk";
import { TokenAssociateTransaction } from "@hashgraph/sdk";
import { TransactionId } from "@hashgraph/sdk";
import { AccountCreateTransaction, Hbar} from "@hashgraph/sdk";
import { HbarUnit } from "@hashgraph/sdk";
import { TransactionRecordQuery} from "@hashgraph/sdk";

import assert from "node:assert";

const client = Client.forTestnet()

Given(/^A Hedera account with more than (\d+) hbar$/, async function (expectedBalance: number) {
    const account = accounts[0];

    if (!account) {
        console.error("❌ Erreur : Aucun compte trouvé dans `accounts[0]` !");
        return;
    }
    this.account = AccountId.fromString(account.id); // 🔥 Stocker le compte dans `this`
    this.firstKey = PrivateKey.fromStringED25519(account.privateKey); // 🔥 Stocker la clé privée
    this.firstAccount = this.account; // ✅ Alias explicite pour éviter les conflits de nom

    client.setOperator(this.account, this.firstKey);

    console.log(`🔍 Vérification du solde du compte : ${this.account}`);

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // const query = new AccountBalanceQuery().setAccountId(this.account);
    // const balance = await query.execute(client);
    // console.log(`✅ Solde actuel : ${balance.hbars.toBigNumber().toNumber()} hbars`);
    // assert.ok(balance.hbars.toBigNumber().toNumber() > expectedBalance, 
        // `⚠️ Solde insuffisant ! Attendu : ${expectedBalance}, Reçu : ${balance.hbars.toBigNumber().toNumber()}`);
    // Solde HBAR lu sur le Mirror Node (voir src/mirror.ts)
    const hbars = await getHbarBalance(this.account.toString());

    console.log(`✅ Solde actuel : ${hbars} hbars`);

    assert.ok(hbars > expectedBalance, 
        `⚠️ Solde insuffisant ! Attendu : ${expectedBalance}, Reçu : ${hbars}`);
});

When(/^I create a token named Test Token \(HTT\)$/, async function () {
    if (!this.account || !this.firstKey) {
        console.error("❌ Erreur : Compte ou clé privée non définis !");
        return;
    }

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // // 🔹 Vérifier le solde actuel
    // const balance = await new AccountBalanceQuery().setAccountId("0.0.4482933").execute(client);
    // console.log(`🔍 Solde actuel du compte payeur : ${balance.hbars.toString()}`);
    // 🔹 Vérifier le solde actuel, lu sur le Mirror Node (voir src/mirror.ts)
    const hbars = await getHbarBalance("0.0.4482933");
    console.log(`🔍 Solde actuel du compte payeur : ${hbars} hbars`);

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // // 🔹 Si solde < 10 HBAR, faire un transfert AVANT la création du token
    // if (balance.hbars.toTinybars() < Hbar.fromTinybars(100000000).toTinybars()) { // Moins de 10 HBAR
    // 🔹 Si solde < 10 HBAR, faire un transfert AVANT la création du token
    if (hbars < 10) { // Moins de 10 HBAR
        console.log("⚠️ Solde insuffisant, transfert de HBAR...");
        await new TransferTransaction()
            .addHbarTransfer(this.firstAccount, Hbar.fromTinybars(-200000000)) // Envoyer 20 HBAR
            .addHbarTransfer("0.0.4482933", Hbar.fromTinybars(200000000)) // Ajouter 20 HBAR
            .execute(client);
        console.log("✅ Transfert effectué !");
    }
    // ⭐ Rétablir l'opérateur sur le premier compte avant la création du token
    if (!this.firstAccount || !this.firstKey) {
        throw new Error("❌ 'firstAccount' ou 'firstKey' est undefined. Vérifie que le step 'Given A Hedera account with more than 10 hbar' s'est bien exécuté avant.");
    }

    client.setOperator(this.firstAccount, this.firstKey);
    console.log("🔄 Opérateur remis sur le premier compte.");

    const transaction = await new TokenCreateTransaction()
        .setTokenName("Test Token")
        .setTokenSymbol("HTT")
        .setDecimals(2)
        .setInitialSupply(1000)
        .setTreasuryAccountId(this.account) // 🔥 Le compte qui détient les tokens
        .setAdminKey(this.firstKey.publicKey) // 🔥 Définir le propriétaire
        .setSupplyKey(this.firstKey.publicKey) // 🔥 Clé pour minter des tokens
        .freezeWith(client);

    // 🔥 Signature et exécution
    const signedTx = await transaction.sign(this.firstKey);
    const txResponse = await signedTx.execute(client);
    const receipt = await txResponse.getReceipt(client);

    this.tokenId = receipt.tokenId?.toString();
    console.log(`✅ Token HTT créé avec ID : ${this.tokenId}`);
});

Then(/^The token has the name "([^"]*)"$/, async function (expectedName : string) {
    if (!this.tokenId) {
        console.error("❌ Erreur : Le token n'a pas été créé !");
        return;
    }

    console.log(`🔍 Vérification du nom du token ${this.tokenId}...`);

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    console.log(`✅ Nom du token reçu : ${tokenInfo.name}`);

    assert.strictEqual(tokenInfo.name, expectedName, `⚠️ Erreur : Nom attendu "${expectedName}", reçu "${tokenInfo.name}"`);
});

Then(/^The token has the symbol "([^"]*)"$/, async function (expectedSymbol : string) {
    if (!this.tokenId) {
        console.error("❌ Erreur : Le token n'a pas été créé !");
        return;
    }

    console.log(`🔍 Vérification du symbole du token ${this.tokenId}...`);

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    console.log(`✅ Symbole du token reçu : ${tokenInfo.symbol}`);

    assert.strictEqual(tokenInfo.symbol, expectedSymbol, `⚠️ Erreur : Symbole attendu "${expectedSymbol}", reçu "${tokenInfo.symbol}"`);
});

Then(/^The token has (\d+) decimals$/, async function (expectedDecimals : number) {
    if (!this.tokenId) {
        console.error("❌ Erreur : Le token n'a pas été créé !");
        return;
    }

    console.log(`🔍 Vérification des décimales du token ${this.tokenId}...`);

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    console.log(`✅ Décimales reçues : ${tokenInfo.decimals}`);

    assert.strictEqual(tokenInfo.decimals, expectedDecimals, 
        `⚠️ Erreur : Décimales attendues "${expectedDecimals}", reçues "${tokenInfo.decimals}"`);
});

Then(/^The token is owned by the account$/, async function () {
    if (!this.tokenId || !this.account) {
        console.error("❌ Erreur : Le token ou le compte n'est pas défini !");
        return;
    }

    console.log(`🔍 Vérification du propriétaire du token ${this.tokenId}...`);

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    if (!tokenInfo.treasuryAccountId) {
        console.error("❌ Erreur : `treasuryAccountId` est null, Hedera n'a pas renvoyé de propriétaire.");
        return;
    }

    console.log(`✅ Propriétaire reçu : ${tokenInfo.treasuryAccountId.toString()}`);

    assert.strictEqual(tokenInfo.treasuryAccountId.toString(), this.account.toString(), 
        `⚠️ Erreur : Le propriétaire attendu est "${this.account}", mais reçu "${tokenInfo.treasuryAccountId}"`);
});

Then(/^An attempt to mint (\d+) additional tokens succeeds$/, async function (mintAmount: number) {
    if (!this.tokenId || !this.account || !this.firstKey) {
        console.error("❌ Erreur : Le token ou le compte n'est pas défini !");
        return;
    }

    console.log(`🚀 Tentative de mint de ${mintAmount} tokens sur ${this.tokenId}...`);

    const transaction = await new TokenMintTransaction()
        .setTokenId(this.tokenId)
        .setAmount(mintAmount)
        .freezeWith(client);

    const signedTx = await transaction.sign(this.firstKey);
    const txResponse = await signedTx.execute(client);
    await txResponse.getReceipt(client);

    console.log(`✅ Mint réussi : ${mintAmount} tokens ajoutés !`);

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    console.log(`✅ Nouvelle supply totale : ${tokenInfo.totalSupply}`);

    const totalSupplyNumber = tokenInfo.totalSupply.toNumber(); // 🔥 Convertir en `number`

    assert.ok(totalSupplyNumber >= 1000 + mintAmount, 
        `⚠️ Erreur : Supply attendue >= ${1000 + mintAmount}, reçue ${tokenInfo.totalSupply}`);  
});

When(/^I create a fixed supply token named Test Token \(HTT\) with (\d+) tokens$/, async function (initialSupply: number) {
    if (!this.account || !this.firstKey) {
        console.error("❌ Erreur : Compte ou clé privée non définis !");
        return;
    }

    console.log(`🚀 Création du token HTT avec supply fixe : ${initialSupply}...`);

    const transaction = await new TokenCreateTransaction()
        .setTokenName("Test Token")
        .setTokenSymbol("HTT")
        .setDecimals(2)
        .setInitialSupply(initialSupply) // 🔥 Définir la supply fixe
        .setTreasuryAccountId(this.account)
        .setAdminKey(this.firstKey.publicKey)
        .freezeWith(client);

    const signedTx = await transaction.sign(this.firstKey);
    const txResponse = await signedTx.execute(client);
    const receipt = await txResponse.getReceipt(client);

    this.tokenId = receipt.tokenId?.toString();
    console.log(`✅ Token HTT (Supply fixe : ${initialSupply}) créé avec ID : ${this.tokenId}`);
});

Then(/^The total supply of the token is (\d+)$/, async function (expectedSupply: number) {
    if (!this.tokenId) {
        console.error("❌ Erreur : Le token n'a pas été créé !");
        return;
    }

    console.log(`🔍 Vérification de la supply totale du token ${this.tokenId}...`);

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    const totalSupplyNumber = tokenInfo.totalSupply.toNumber(); // 🔥 Convertir `Long` en `number`
    console.log(`✅ Supply totale reçue : ${totalSupplyNumber}`);

    assert.strictEqual(totalSupplyNumber, expectedSupply, 
        `⚠️ Erreur : Supply attendue "${expectedSupply}", reçue "${totalSupplyNumber}"`);
});

Then(/^An attempt to mint tokens fails$/, async function () {
    if (!this.tokenId || !this.account || !this.firstKey) {
        console.error("❌ Erreur : Le token ou le compte n'est pas défini !");
        return;
    }

    console.log(`🚀 Tentative de mint impossible sur le token ${this.tokenId}...`);

    try {
        const transaction = await new TokenMintTransaction()
            .setTokenId(this.tokenId)
            .setAmount(100) // 🔥 Essai de mint de 100 tokens
            .freezeWith(client);
        
        const signedTx = await transaction.sign(this.firstKey);
        const txResponse = await signedTx.execute(client);
        await txResponse.getReceipt(client);

        console.error("❌ Erreur : La transaction de mint n'aurait pas dû réussir !");
    } catch (error) {
        console.log("✅ Échec de mint confirmé, le token a une supply fixe !");
    }

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    console.log(`✅ Supply finale inchangée : ${tokenInfo.totalSupply.toNumber()}`);
});

Given(/^A first hedera account with more than (\d+) hbar$/, async function (expectedBalance: number) {
    const acc = accounts[0];
    this.account = AccountId.fromString(acc.id);
    this.firstKey = PrivateKey.fromStringED25519(acc.privateKey);
    client.setOperator(this.account, this.firstKey);

   console.log("🔍 Debug - this.account est maintenant défini :", this.account);
    if (!this.account) {
    throw new Error("❌ 'this.account' est undefined ! Vérifie que ce step est bien exécuté avant la création du token.");
    }

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // const query = new AccountBalanceQuery().setAccountId(this.account);
    // const balance = await query.execute(client);
    // console.log(`✅ Solde du premier compte : ${balance.hbars.toBigNumber().toNumber()} hbars`);
    // assert.ok(balance.hbars.toBigNumber().toNumber() > expectedBalance, "⚠️ Solde insuffisant !");
    // Solde HBAR lu sur le Mirror Node (voir src/mirror.ts)
    const hbars = await getHbarBalance(this.account.toString());
    console.log(`✅ Solde du premier compte : ${hbars} hbars`);

    assert.ok(hbars > expectedBalance, "⚠️ Solde insuffisant !");
});

Given(/^A second Hedera account$/, async function () {
    const acc2 = accounts[1];
    this.secondAccount = AccountId.fromString(acc2.id);
    this.secondKey = PrivateKey.fromStringED25519(acc2.privateKey);
   // client.setOperator(this.secondAccount, this.secondKey);

    console.log(`✅ Second compte configuré : ${this.secondAccount.toString()}`);
});

Given(/^A token named Test Token \(HTT\) with (\d+) tokens$/, async function (initialSupply: number) {
    if (!this.account) {
        console.error("⚠️ `this.account` est undefined, tentative de récupération...");
        const acc = accounts[0];
        this.account = AccountId.fromString(acc.id); // 🔥 Redéfinir `this.account`
        this.firstKey = PrivateKey.fromStringED25519(acc.privateKey);
    }
    
    const transaction = await new TokenCreateTransaction()
        .setTokenName("Test Token")
        .setTokenSymbol("HTT")
        .setDecimals(2)
        .setInitialSupply(initialSupply)
        .setTreasuryAccountId(this.account)
        .setAdminKey(this.firstKey.publicKey)
        .freezeWith(client);

    const signedTx = await transaction.sign(this.firstKey);
    const txResponse = await signedTx.execute(client);
    const receipt = await txResponse.getReceipt(client);

    this.tokenId = receipt.tokenId?.toString();

    if (!this.secondAccount) {
        console.error("⚠️ `this.secondAccount` est undefined, tentative de récupération...");
        const acc2 = accounts[1];
        this.secondAccount = AccountId.fromString(acc2.id);
        this.secondKey = PrivateKey.fromStringED25519(acc2.privateKey);
    }

    // Associer le compte au token
    await new TokenAssociateTransaction()
        .setAccountId(this.secondAccount)
        .setTokenIds([this.tokenId])
        .freezeWith(client)
        .sign(this.secondKey)
        .then(tx => tx.execute(client))
        .then(res => res.getReceipt(client));

    console.log(`✅ Token HTT créé avec supply initiale : ${initialSupply}, ID : ${this.tokenId}`);
});

Given(/^The first account holds (\d+) HTT tokens$/, async function (expectedAmount: number) {
    if (!this.tokenId || !this.account) {
        console.error("❌ Erreur : Token ou compte non définis !");
        return;
    }

    const query = new TokenInfoQuery().setTokenId(this.tokenId);
    const tokenInfo = await query.execute(client);

    console.log(`🔍 Solde du premier compte : ${tokenInfo.totalSupply.toNumber()} HTT`);
    assert.ok(tokenInfo.totalSupply.toNumber() >= expectedAmount, 
        `⚠️ Erreur : Solde insuffisant ! Attendu "${expectedAmount}", reçu "${tokenInfo.totalSupply.toNumber()}"`);
});

Given(/^The second account holds (\d+) HTT tokens$/, async function (expectedAmount: number) {
    if (!this.tokenId || !this.secondAccount) {
        console.error("❌ Erreur : Token ou second compte non définis !");
        return;
    }

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026). L'association est maintenant lue sur le Mirror Node.
    // // ⚠️ S'assurer que le second compte est associé au token
    // const balanceCheck = await new AccountBalanceQuery().setAccountId(this.secondAccount).execute(client);
    // if (balanceCheck.tokens && balanceCheck.tokens.get(this.tokenId) !== undefined) {
        // console.log(`⚠️ Le second compte est déjà associé au token ${this.tokenId}, association ignorée.`);
    // } else {
        // await new TokenAssociateTransaction()
            // .setAccountId(this.secondAccount)
            // .setTokenIds([this.tokenId])
            // .freezeWith(client)
            // .sign(this.secondKey)
            // .then(tx => tx.execute(client))
            // .then(res => res.getReceipt(client));
        // console.log(`✅ Association réalisée pour le second compte.`);
    // }
    // ⚠️ S'assurer que le second compte est associé au token.
    // L'association est lue sur le Mirror Node (voir src/mirror.ts).
    const alreadyAssociated =
        (await getTokenBalance(this.secondAccount.toString(), this.tokenId.toString())) !== undefined;
    if (alreadyAssociated) {
        console.log(`⚠️ Le second compte est déjà associé au token ${this.tokenId}, association ignorée.`);
    } else {
        try {
            await new TokenAssociateTransaction()
                .setAccountId(this.secondAccount)
                .setTokenIds([this.tokenId])
                .freezeWith(client)
                .sign(this.secondKey)
                .then(tx => tx.execute(client))
                .then(res => res.getReceipt(client));
            console.log(`✅ Association réalisée pour le second compte.`);
        } catch (err: any) {
            // Le Mirror Node a quelques secondes de retard : une association faite juste avant
            // peut ne pas encore y apparaître. Le réseau répond alors TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT,
            // ce qui confirme que le compte est bien associé : on ignore cette erreur, et seulement elle.
            if (err?.status?.toString() !== Status.TokenAlreadyAssociatedToAccount.toString()) {
                throw err;
            }
            console.log(`⚠️ Le second compte était déjà associé au token ${this.tokenId}.`);
        }
    }

    console.log(`✅ Second compte associé au token ${this.tokenId}`);

    // 🔄 Transfert depuis la trésorerie (this.account) vers le second compte
    await new TransferTransaction()
        .addTokenTransfer(this.tokenId, this.account, -expectedAmount)
        .addTokenTransfer(this.tokenId, this.secondAccount, expectedAmount)
        .freezeWith(client)
        .sign(this.firstKey)
        .then(tx => tx.execute(client))
        .then(res => res.getReceipt(client));

    console.log(`✅ Transféré ${expectedAmount} HTT au second compte`);

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // const balance = await new AccountBalanceQuery().setAccountId(this.secondAccount).execute(client);
     // if (balance.tokens === null || balance.tokens.get(this.tokenId) === undefined) {
    // console.error(`❌ Aucun token ${this.tokenId} trouvé pour le second compte. Association manquante ?`);
    // return;
    // }
    // const actualAmount = balance.tokens.get(this.tokenId)?.toNumber() ?? 0;
    // if (balance.tokens === null || balance.tokens.get(this.tokenId) === undefined) {
    // console.error(`❌ Aucun token ${this.tokenId} trouvé pour le second compte. Association manquante ?`);
    // return;
    // }
    // console.log(`🔍 Solde du second compte : ${actualAmount} HTT`);
    // assert.ok(actualAmount >= expectedAmount, 
        // `⚠️ Erreur : Solde insuffisant ! Attendu "${expectedAmount}", reçu "${actualAmount}"`);
    // Le transfert vient d'avoir lieu : on attend que le Mirror Node affiche au moins le
    // montant attendu (quelques secondes de retard possibles, 10 secondes au maximum).
    const tokenBalance = await waitForTokenBalance(this.secondAccount.toString(), this.tokenId.toString(),
        (balance) => balance !== undefined && balance >= expectedAmount);
    if (tokenBalance === undefined) {
        console.error(`❌ Aucun token ${this.tokenId} trouvé pour le second compte. Association manquante ?`);
        return;
    }
    const actualAmount = tokenBalance;

    console.log(`🔍 Solde du second compte : ${actualAmount} HTT`);
    assert.ok(actualAmount >= expectedAmount, 
        `⚠️ Erreur : Solde insuffisant ! Attendu "${expectedAmount}", reçu "${actualAmount}"`);
});

When(/^The first account creates a transaction to transfer (\d+) HTT tokens to the second account$/, async function (amount: number) {
    if (!this.tokenId || !this.account || !this.secondAccount) {
        console.error("❌ Erreur : Paramètres manquants pour créer la transaction !");
        return;
    }

    this.transferTx = await new TransferTransaction()
        .addTokenTransfer(this.tokenId, this.account, -amount)
        .addTokenTransfer(this.tokenId, this.secondAccount, amount)
        .freezeWith(client);

    console.log(`✅ Transaction préparée pour transférer ${amount} HTT du premier vers le second compte.`);
});

When(/^The first account submits the transaction$/, async function () {
    // Sélectionne la transaction à soumettre selon la présence de multiTransferTx
    const txToSubmit = this.multiTransferTx ? this.multiTransferTx : this.transferTx;
  
    if (!txToSubmit) {
        throw new Error("❌ Transaction manquante !");
    }
    // ✅ Signer avec chaque clé nécessaire AVANT l'exécution

    if (this.firstKey) {
        console.log("🔐 Signature avec firstKey");
        await txToSubmit.sign(this.firstKey);
    } else {
        throw new Error("❌ Clé 'firstKey' manquante !");
    }

    if (this.secondKey) {
        console.log("🔐 Signature avec secondKey");
        await txToSubmit.sign(this.secondKey);
    }
    if (this.thirdKey) {
        console.log("🔐 Signature avec thirdKey");
        await txToSubmit.sign(this.thirdKey);
    }

    if (this.fourthKey) {
        console.log("🔐 Signature avec fourthKey");
        await txToSubmit.sign(this.fourthKey);
    }
    // 🚀 Exécuter la transaction
    const txResponse = await txToSubmit.execute(client);
    const receipt = await txResponse.getReceipt(client);
    console.log(`✅ Transaction soumise, statut : ${receipt.status.toString()}`);

    // Récupère  le Record pour en extraire les fees
    const record = await txResponse.getRecord(client);
    this.feePaid = record.transactionFee.toTinybars().toNumber();    // stocke un simple Number
    console.log(`💸 Frais payés stockés : ${this.feePaid} tinybars`);
});

When(/^The second account creates a transaction to transfer (\d+) HTT tokens to the first account$/, async function (amount : number) {
    if (!this.tokenId || !this.account || !this.secondAccount) {
        console.error("❌ Erreur : Paramètres manquants pour créer la transaction !");
        return;
    }

    this.transferTx = await new TransferTransaction()
        .setTransactionId(TransactionId.generate(this.account)) // 🔥 Définir un ID unique AVANT de figer la transaction
        .addTokenTransfer(this.tokenId, this.secondAccount, -amount)
        .addTokenTransfer(this.tokenId, this.account, amount)
        .freezeWith(client) // 🔥 Figer la transaction après l'ID
        .sign(this.secondKey); // 🔐 signature du second compte ici


    // stockage de amount
    this.amount = amount;    

    console.log(`✅ Transaction préparée pour transférer ${amount} HTT du second vers le premier compte.`); 
});

Then(/^The first account has paid for the transaction fee$/, async function () {
    if (this.feePaid == null) {
        throw new Error("❌ 'feePaid' non défini. Vérifie le step de soumission de la TX.");
    }

    console.log(`🔍 Vérification des frais : ${this.feePaid} tinybars`);
    assert(this.feePaid > 0, `⚠️ Les frais devraient être > 0 mais ont été ${this.feePaid}`);
});

Given(/^A first hedera account with more than (\d+) hbar and (\d+) HTT tokens$/, async function (hbarAmount, tokenAmount) {
    
    // Si ce compte n'est pas encore défini, on l'assigne manuellement
    if (!this.firstAccount) {
        this.firstAccount = AccountId.fromString(accounts[0].id);
        console.log("⚠️ firstAccount n'était pas défini, ID fixé manuellement :", this.firstAccount.toString());
    } else {
        console.log("✅ firstAccount déjà défini :", this.firstAccount.toString());
    }
    // Charger la clé privée associée au premier compte
    if (!this.firstKey) {
        this.firstKey = PrivateKey.fromString(accounts[0].privateKey);
        console.log("🔑 Clé privée du premier compte chargée.");
    }
});

Given(/^A second Hedera account with (\d+) hbar and (\d+) HTT tokens$/, async function (hbarAmount, tokenAmount) {
    
     // 🔐 Génération de la clé privée du second compte
    const secondKey = PrivateKey.generateED25519();
    this.secondKey = secondKey;

    // 🧾 Création du compte Hedera avec solde initial
    const createTx = await new AccountCreateTransaction()
        .setKey(secondKey.publicKey)
        .setInitialBalance(Hbar.from(Number(hbarAmount), HbarUnit.Hbar))
        .execute(client);
    const receipt = await createTx.getReceipt(client);
    this.secondAccount = receipt.accountId;

    console.log(`✅ secondAccount créé : ${this.secondAccount.toString()}`);
     // 🔗 Association du second compte au token
    const associateTx = await new TokenAssociateTransaction()
        .setAccountId(this.secondAccount)
        .setTokenIds([this.tokenId])
        .freezeWith(client)
        .sign(secondKey);
    await associateTx.execute(client);

    console.log(`✅ secondAccount associé au token ${this.tokenId}`);

     // 🔄 Transfert des tokens HTT vers le second compte
    const transferTx = await new TransferTransaction()
        .addTokenTransfer(this.tokenId, this.firstAccount, -Number(tokenAmount))
        .addTokenTransfer(this.tokenId, this.secondAccount, Number(tokenAmount))
        .freezeWith(client)
        .sign(this.firstKey);
    await transferTx.execute(client);

    console.log(`✅ ${tokenAmount} HTT transférés à secondAccount`);
});

Given(/^A third Hedera account with (\d+) hbar and (\d+) HTT tokens$/, async function (hbarAmount, tokenAmount) {
    // Génération et stockage de la clé du troisième compte
    const thirdKey = PrivateKey.generateED25519();
    this.thirdKey = thirdKey;
  
    // Création du compte avec un solde initial en Hbar
    const accountTx = await new AccountCreateTransaction()
        .setKey(thirdKey.publicKey)
        .setInitialBalance(Hbar.from(Number(hbarAmount), HbarUnit.Hbar))
        .execute(client);
    const receipt = await accountTx.getReceipt(client);
    this.thirdAccount = receipt.accountId;
  
    console.log(`✅ thirdAccount créé : ${this.thirdAccount.toString()}`);

    // Associer le token à thirdAccount
    const associateTx = await new TokenAssociateTransaction()
        .setAccountId(this.thirdAccount)
        .setTokenIds([this.tokenId])
        .freezeWith(client);
    await associateTx.sign(thirdKey);
    await associateTx.execute(client);
  
    // Transférer les tokens depuis le premier compte vers thirdAccount
    const transferTx = await new TransferTransaction()
        .addTokenTransfer(this.tokenId, this.firstAccount, -Number(tokenAmount))
        .addTokenTransfer(this.tokenId, this.thirdAccount, Number(tokenAmount))
        .freezeWith(client);
    await transferTx.sign(this.firstKey);
    await transferTx.sign(thirdKey);
    await transferTx.execute(client);
  
    console.log(`✅ ${tokenAmount} HTT transférés à thirdAccount`);
});
  
Given(/^A fourth Hedera account with (\d+) hbar and (\d+) HTT tokens$/, async function (hbarAmount, tokenAmount) {
   // Génération et stockage de la clé du quatrième compte
    const fourthKey = PrivateKey.generateED25519();
    this.fourthKey = fourthKey;
  
    // Création du compte avec un solde initial en Hbar
    const accountTx = await new AccountCreateTransaction()
        .setKey(fourthKey.publicKey)
        .setInitialBalance(Hbar.from(Number(hbarAmount), HbarUnit.Hbar))
        .execute(client);
    const receipt = await accountTx.getReceipt(client);
    this.fourthAccount = receipt.accountId;
  
    console.log(`✅ fourthAccount créé : ${this.fourthAccount.toString()}`);

    // Associer le token à fourthAccount
    const associateTx = await new TokenAssociateTransaction()
        .setAccountId(this.fourthAccount)
        .setTokenIds([this.tokenId])
        .freezeWith(client);
    await associateTx.sign(fourthKey);
    await associateTx.execute(client);
  
    // Transférer les tokens depuis le premier compte vers fourthAccount
    const transferTx = await new TransferTransaction()
        .addTokenTransfer(this.tokenId, this.firstAccount, -Number(tokenAmount))
        .addTokenTransfer(this.tokenId, this.fourthAccount, Number(tokenAmount))
        .freezeWith(client);
    await transferTx.sign(this.firstKey);
    await transferTx.sign(fourthKey);
    await transferTx.execute(client);
  
    console.log(`✅ ${tokenAmount} HTT transférés à fourthAccount`);
});

When(/^A transaction is created to transfer (\d+) HTT tokens out of the first and second account and (\d+) HTT tokens into the third account and (\d+) HTT tokens into the fourth account$/, async function (amountOut, amountInThird, amountInFourth) {
    if (!this.firstAccount || !this.secondAccount || !this.thirdAccount || !this.fourthAccount || !this.tokenId) {
        throw new Error("❌ Erreur : Un des comptes ou le token HTT est undefined !");
    }

    // 🔍 Debug - Vérification des transferts avant exécution
    console.log("🔍 Vérification des transferts multi-party HTT :", {
        firstAccount: { id: this.firstAccount.toString(), amount: -amountOut },
        secondAccount: { id: this.secondAccount.toString(), amount: -amountOut },
        thirdAccount: { id: this.thirdAccount.toString(), amount: amountInThird },
        fourthAccount: { id: this.fourthAccount.toString(), amount: amountInFourth }
    });
     // 🔍 Debug - Vérification des comptes impliqués
    console.log("🔍 ID des comptes utilisés dans la transaction :", {
        firstAccount: this.firstAccount.toString(),
        secondAccount: this.secondAccount.toString(),
        thirdAccount: this.thirdAccount.toString(),
        fourthAccount: this.fourthAccount.toString()
    });

    const totalSum = (-amountOut - amountOut + amountInThird + amountInFourth);
    console.log(`🔍 Vérification de l'équilibre des transferts HTT : Total = ${totalSum}`);

    // 🔥 Exécution de la transaction multi-party
    this.multiTransferTx = await new TransferTransaction()
        .setTransactionId(TransactionId.generate(this.firstAccount)) 
        .addTokenTransfer(this.tokenId, this.firstAccount, -amountOut)
        .addTokenTransfer(this.tokenId, this.secondAccount, -amountOut)
        .addTokenTransfer(this.tokenId, this.thirdAccount, amountInThird)
        .addTokenTransfer(this.tokenId, this.fourthAccount, amountInFourth)
        .freezeWith(client);

    console.log(`✅ Transaction multi-party préparée.`);
});

Then(/^The third account holds (\d+) HTT tokens$/, async function (expectedAmount) {
    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
   // const balance = await new AccountBalanceQuery()
        // .setAccountId(this.thirdAccount)
        // .execute(client);
    // console.log("🔍 Structure complète de balance :", JSON.stringify(balance, null, 2));
    // const tokenBalance = balance.tokens?.get(this.tokenId.toString())?.toNumber() ?? 0;
    // console.log(`🔍 Solde thirdAccount : ${tokenBalance} HTT`);
    // assert.strictEqual(tokenBalance, Number(expectedAmount));
    // Le transfert vient d'avoir lieu : on attend que le Mirror Node affiche le solde attendu
    // (quelques secondes de retard possibles, 10 secondes au maximum).
    const tokenBalance = (await waitForTokenBalance(this.thirdAccount.toString(), this.tokenId.toString(),
        (balance) => balance === Number(expectedAmount))) ?? 0;
    console.log(`🔍 Solde thirdAccount : ${tokenBalance} HTT`);
    assert.strictEqual(tokenBalance, Number(expectedAmount));
});

Then(/^The fourth account holds (\d+) HTT tokens$/, async function (expectedAmount) {
    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
   // const balance = await new AccountBalanceQuery()
        // .setAccountId(this.fourthAccount)
        // .execute(client);
    // console.log("🔍 Structure complète de balance :", JSON.stringify(balance, null, 2));
    // const tokenBalance = balance.tokens?.get(this.tokenId.toString())?.toNumber() ?? 0// 
    // console.log(`🔍 Solde fourthAccount : ${tokenBalance} HTT`);
    // assert.strictEqual(tokenBalance, Number(expectedAmount));
    // Le transfert vient d'avoir lieu : on attend que le Mirror Node affiche le solde attendu
    // (quelques secondes de retard possibles, 10 secondes au maximum).
    const tokenBalance = (await waitForTokenBalance(this.fourthAccount.toString(), this.tokenId.toString(),
        (balance) => balance === Number(expectedAmount))) ?? 0;
    console.log(`🔍 Solde fourthAccount : ${tokenBalance} HTT`);
    assert.strictEqual(tokenBalance, Number(expectedAmount));
});
