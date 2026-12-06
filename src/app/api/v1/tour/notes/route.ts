import { NextResponse } from "next/server";
import { loadPresenterNotes } from "@/lib/tour/presenterNotes";

export async function GET(): Promise<NextResponse> {
  const notes = loadPresenterNotes();
  return NextResponse.json({
    ok: true,
    ...notes,
  });
}
