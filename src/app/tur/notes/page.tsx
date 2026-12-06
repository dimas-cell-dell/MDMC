import React from "react";
import { loadPresenterNotes } from "@/lib/tour/presenterNotes";
import { Notes } from "@/components/tour/Notes";

export const metadata = {
  title: 'Catatan Presenter — "Satu Hari di MDMC DIY" | MDIS',
};

export default function TurNotesPage() {
  const notes = loadPresenterNotes();
  return <Notes initialNotes={notes} />;
}
