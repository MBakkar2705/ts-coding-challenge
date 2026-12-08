import { Given, Then, When } from "@cucumber/cucumber";
import { setDefaultTimeout } from "@cucumber/cucumber";
setDefaultTimeout(20000); // Augmente le délai à 20 secondes

import {
  TransferTransaction, Hbar,
  // AccountBalanceQuery, // Retirée : supprimée par Hedera (nœuds v0.77, 2026), remplacée par le Mirror Node
  AccountId,
  Client,
  PrivateKey, RequestType,
  TopicCreateTransaction, TopicInfoQuery,
  TopicMessageQuery, TopicMessageSubmitTransaction
} from "@hashgraph/sdk";
import { HbarUnit } from "@hashgraph/sdk"; // Ajoute l'import de HbarUnit
import { KeyList } from "@hashgraph/sdk"; // Ajoute KeyList pour gestion clé threshold
import { accounts } from "../../src/config";
import { getHbarBalance } from "../../src/mirror"; // Soldes lus sur le Mirror Node
import assert from "node:assert";
import ConsensusSubmitMessage = RequestType.ConsensusSubmitMessage;

// Pre-configured client for test network (testnet)
const client = Client.forTestnet()

//Set the operator with the account ID and private key

Given(/^a first account with more than (\d+) hbars$/, async function (expectedBalance: number) {
    const acc = accounts[0]
    const account: AccountId = AccountId.fromString(acc.id);
    this.account = account
    const privKey: PrivateKey = PrivateKey.fromStringED25519(acc.privateKey);
    this.privKey = privKey
    client.setOperator(this.account, privKey);

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // //Create the query request
    // const query = new AccountBalanceQuery().setAccountId(account);
    // const balance = await query.execute(client)
    // console.log(`✅ Vérification finale du solde: ${balance.hbars.toBigNumber().toNumber()} hbars`);
    // assert.ok(balance.hbars.toBigNumber().toNumber() > expectedBalance, "⚠️ Solde toujours insuffisant après transfert !");
    // Solde HBAR lu sur le Mirror Node (voir src/mirror.ts)
    const hbars = await getHbarBalance(account.toString());
    console.log(`✅ Vérification finale du solde: ${hbars} hbars`);
    assert.ok(hbars > expectedBalance, "⚠️ Solde toujours insuffisant après transfert !");
});


When(/^A topic is created with the memo "([^"]*)" with the first account as the submit key$/, async function (memo: string) {
    const transaction = await new TopicCreateTransaction()
        .setTopicMemo(memo)  // Définir le mémo du topic
        .setAdminKey(this.privKey.publicKey)  // Utiliser la clé publique comme admin key
        .setSubmitKey(this.privKey.publicKey) // Définir la clé de soumission

    const txResponse = await transaction.execute(client); // Exécuter la transaction
    const receipt = await txResponse.getReceipt(client); // Récupérer le reçu
    this.topicId = receipt.topicId?.toString(); // Stocker l’ID du topic
    
    console.log(`✅ Topic créé avec ID : ${this.topicId.toString()} et mémo "${memo}"`);
});

When(/^The message "([^"]*)" is published to the topic$/, async function (message: string) {
    const transaction = await new TopicMessageSubmitTransaction()
        .setTopicId(this.topicId)  // Définir l'ID du topic
        .setMessage(message);  // Définir le message à publier

    const txResponse = await transaction.execute(client); // Exécuter la transaction
    const receipt = await txResponse.getReceipt(client); // Récupérer le reçu
    console.log(`✅ Message publié sur le topic ${this.topicId.toString()} : "${message}"`);
});

Then(/^The message "([^"]*)" is received by the topic and can be printed to the console$/, async function (message: string) {
    console.log(`📌 Topic créé avec ID : ${this.topicId}`);
    if (!this.topicId) {
      console.error("❌ Problème : ID du topic non attribué !");
      return;
    }

    return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
            console.error(`❌ Timeout : Le message "${message}" n'a pas été reçu dans le délai imparti.`);
            reject(new Error(`Timeout: Message "${message}" non reçu.`));
        }, 15000); // 15 secondes, ajustable selon la latence du réseau

        new TopicMessageQuery()
            .setTopicId(this.topicId)
            .setStartTime(0)
            .subscribe(
                client,
                (messageError, error) => {
                    console.error(`❌ Erreur de réception du message :`, error);
                    clearTimeout(timeout);
                    reject(error);
                },
                (messageData) => {
                    if (messageData && messageData.contents) {
                        const receivedMessage = messageData.contents.toString();
                        console.log(`✅ Message reçu et décodé correctement : "${receivedMessage}"`);

                        if (receivedMessage === message) {
                            console.log(`✅ Succès : Le message attendu a bien été reçu !`);
                            clearTimeout(timeout);
                            resolve();
                        }
                    } else {
                        console.warn(`❌ Message reçu mais vide ou corrompu.`);
                    }
                }
            );
    });
});
      
Given(/^A second account with more than (\d+) hbars$/, async function (expectedBalance: number) {
    
    const acc2 = accounts[1]; // 🔥 Récupération du deuxième compte
    if (!acc2) {
        console.error("❌ Erreur : `accounts[1]` est introuvable !");
        return;
    }

    const secondAccount: AccountId = AccountId.fromString(acc2.id);
    this.secondAccount = secondAccount;

    const secondPrivKey: PrivateKey = PrivateKey.fromStringED25519(acc2.privateKey);
    this.secondPrivKey = secondPrivKey;

    client.setOperator(this.secondAccount, secondPrivKey); // 🔥 Assurer que le client peut utiliser le second compte

    // Ancien code : AccountBalanceQuery a été supprimée par Hedera (nœuds v0.77, 2026).
    // // 🔍 Vérification du solde avant transfert
    // const query = new AccountBalanceQuery().setAccountId(this.secondAccount);
    // const balance = await query.execute(client);
    // console.log(`✅ Solde du second compte : ${balance.hbars.toBigNumber().toNumber()} hbars`);
    // assert.ok(balance.hbars.toBigNumber().toNumber() > expectedBalance, "⚠️ Solde toujours insuffisant !");
    // 🔍 Vérification du solde avant transfert, lu sur le Mirror Node (voir src/mirror.ts)
    const hbars = await getHbarBalance(this.secondAccount.toString());
    console.log(`✅ Solde du second compte : ${hbars} hbars`);
    assert.ok(hbars > expectedBalance, "⚠️ Solde toujours insuffisant !");
});

Given(/^A (\d+) of (\d+) threshold key with the first and second account$/, async function (m: number, n: number) {

    if (!this.account || !this.secondAccount) {
        console.error("❌ Erreur : Un des comptes n'est pas défini !");
        return;
    }
    // 🔥 Création d'une clé seuil avec les comptes
    const thresholdKey = new KeyList([
        this.privKey.publicKey,
        this.secondPrivKey.publicKey
    ], m); // `m` signatures requises sur `n` comptes

    this.thresholdKey = thresholdKey; // Stocker la clé seuil pour l’utiliser plus tard

    console.log(`✅ Clé seuil ${m} of ${n} créée avec succès !`);
});

When(/^A topic is created with the memo "([^"]*)" with the threshold key as the submit key$/, async function (memo:string) {
    if (!this.thresholdKey) {
        console.error("❌ Erreur : La clé seuil n'est pas définie !");
        return;
    }

    const transaction = await new TopicCreateTransaction()
        .setTopicMemo(memo)  // 🔥 Définir le mémo du topic
        .setAdminKey(this.privKey.publicKey)  // 🔥 Utiliser la clé publique comme admin key
        .setSubmitKey(this.thresholdKey) // 🔥 Définir la clé seuil comme clé de soumission
        .freezeWith(client); // 🔥 Geler la transaction avant d'ajouter les signatures

    // 🔥 Ajouter les signatures nécessaires
    const signedTx = await transaction.sign(this.privKey);
    const fullySignedTx = await signedTx.sign(this.secondPrivKey);

    // 🔥 Exécuter la transaction
    // const txResponse = await transaction.execute(client); // 🔥 Exécuter la transaction
    const txResponse = await fullySignedTx.execute(client); // 🔥 Exécuter la transaction
    
    await new Promise(resolve => setTimeout(resolve, 3000)); // 🔥 Attendre 3 secondes avant de récupérer le reçu
    const receipt = await txResponse.getReceipt(client); // 🔥 Récupérer le reçu
    this.topicId = receipt.topicId?.toString(); // 🔥 Stocker l’ID du topic

    console.log(`✅ Topic créé avec ID : ${this.topicId} et mémo "${memo}"`);
    // 🔥 Attendre 5 secondes avant la souscription
    await new Promise(resolve => setTimeout(resolve, 5000));
});





