import "dotenv/config";

export interface Account {
  id: string, privateKey: string
}

const { MY_ACCOUNT_ID, MY_PRIVATE_KEY } = process.env;
if (!MY_ACCOUNT_ID || !MY_PRIVATE_KEY) {
  throw new Error("Set MY_ACCOUNT_ID and MY_PRIVATE_KEY in .env (see .env.example)");
}

export const accounts: Account[] = [
  {id: MY_ACCOUNT_ID, privateKey: MY_PRIVATE_KEY},
  {id: "0.0.4482933", privateKey: "302e020100300506032b657004220420ddbcd2dd06b944a760866253bcac98a73e536e5c4447081dfa773971fe33ec18"},
  {id: "0.0.4482936", privateKey: "302e020100300506032b6570042204200ad3d773e73089909b27a486db9a054402c96ad1ab413c49ef669ae9df509070"}, 
  {id: "0.0.4482934", privateKey: "302e020100300506032b6570042204206be6a20416741195b268b2dd6fd5584d141b2bdd07b4126c31a1925d425631cc"},
  {id: "0.0.4482932", privateKey: "302e020100300506032b657004220420f196c19b4a06e56ca3633d0b2391a090afcebd1fde27f0c398a5b90ab2c08b52"},
  {id: "0.0.4482935", privateKey: "302e020100300506032b657004220420e6ea695940d0e2a2d747d0cff1ee65c0a48688c8c7381596ee738a0f8e891413"}
  
]

