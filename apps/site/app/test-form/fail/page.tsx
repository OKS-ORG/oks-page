// Test builds only: a public page that fails while it is made, to show what a visitor sees then (audit Q2).
import { notFound } from "next/navigation";
import { connection } from "next/server";

export default async function TestFail() {
  await connection();
  if (!process.env["OKS_TEST"]) notFound();
  throw new Error("A fault made on purpose by the test page.");
}
