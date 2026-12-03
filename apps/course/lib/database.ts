import postgres from "postgres";

let connection: ReturnType<typeof postgres> | undefined;

export function courseDatabase() {
  const url = process.env.COURSE_DATABASE_URL;
  if (!url)
    throw new Error("Set COURSE_DATABASE_URL to use the course workspace.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(url).hostname,
  );
  return (connection ??= postgres(url, {
    ssl: local ? false : "require",
    prepare: false,
    max: 4,
  }));
}
