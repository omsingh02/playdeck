import { PeerServer } from "peer";

const port = Number(process.env.PEER_PORT ?? 9000);
const server = PeerServer({ port, path: "/" });

console.log(`local PeerServer listening on http://localhost:${port}/`);

const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
