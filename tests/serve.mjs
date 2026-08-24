import { startStaticServer } from "./server-lib.mjs";

const port = Number(process.env.PORT || 4173);
await startStaticServer({ port });
console.log("READY http://127.0.0.1:" + port);
