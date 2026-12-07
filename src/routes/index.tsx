import { createFileRoute } from "@tanstack/react-router";
import { StillLife } from "@/components/still-life";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return <StillLife />;
}
