import { createFileRoute } from "@tanstack/react-router";
import { handleLobby } from "@/lib/game/lobby.server";

const handle = ({ request }: { request: Request }) => handleLobby(request);

export const Route = createFileRoute("/api/lobby")({
  server: { handlers: { GET: handle, POST: handle } },
});
