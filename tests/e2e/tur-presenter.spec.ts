import { expect, test } from "@playwright/test";

test.describe("S-11 Sinkronisasi Catatan Presenter via BroadcastChannel & Pintasan Keyboard", () => {
  test("Player (/tur) dan Notes (/tur/notes) tersinkronisasi 2 arah via BroadcastChannel dengan naskah docs/NASKAH-PRESENTER.md", async ({
    context,
  }) => {
    const playerPage = await context.newPage();
    const notesPage = await context.newPage();

    await playerPage.goto("/tur/1?play=1", { waitUntil: "domcontentloaded" });
    await expect(playerPage.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 1 / 20"
    );
    await expect(playerPage.getByTestId("tour-spotlight-box")).toBeVisible();

    // Buka jendela Notes pada tab kedua di BrowserContext yang sama
    await notesPage.goto("/tur/notes", { waitUntil: "domcontentloaded" });
    await expect(notesPage.getByTestId("presenter-notes-root")).toBeVisible();
    await expect(notesPage.getByTestId("presenter-active-bab")).toContainText(
      "Bab 1 / 20"
    );
    await expect(notesPage.getByTestId("presenter-katakan-text")).toContainText(
      "setengah enam pagi"
    );

    // Maju di Player (ArrowRight) -> Notes otomatis mengikuti ke Bab 2
    await playerPage.bringToFront();
    await playerPage.keyboard.press("ArrowRight");
    await expect(playerPage.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 2 / 20"
    );
    await expect(notesPage.getByTestId("presenter-active-bab")).toContainText(
      "Bab 2 / 20"
    );
    await expect(notesPage.getByTestId("presenter-katakan-text")).toContainText(
      "Perban BMKG No. 9/2022"
    );

    // Kendali balik dari Notes (tombol Berikutnya) -> Player maju ke Bab 3
    await notesPage.bringToFront();
    await notesPage.getByTestId("presenter-cmd-next").click();
    await expect(playerPage.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 3 / 20"
    );
    await expect(notesPage.getByTestId("presenter-active-bab")).toContainText(
      "Bab 3 / 20"
    );

    // Uji pintasan keyboard Blackout (B) & Laci Bab (L) di Player
    await playerPage.bringToFront();
    await playerPage.keyboard.press("b");
    await expect(playerPage.getByTestId("tour-blackout-overlay")).toBeVisible();
    await playerPage.keyboard.press("b");
    await expect(playerPage.getByTestId("tour-blackout-overlay")).toHaveCount(0);

    await playerPage.keyboard.press("l");
    await expect(playerPage.getByTestId("tour-chapter-drawer")).toBeVisible();
    await playerPage.keyboard.press("Escape");
    await expect(playerPage.getByTestId("tour-chapter-drawer")).toHaveCount(0);

    await notesPage.close();
    await playerPage.close();
  });
});
