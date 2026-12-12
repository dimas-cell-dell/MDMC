import { expect, test } from "@playwright/test";

test.describe("S-11 Satu Dunia, Satu Angka (Narasi Tur = Layar Iframe = SITREP = Ringkasan)", () => {
  test("angka Bab 8, Bab 14, Bab 17, Bab 19 (SITREP), dan Ringkasan 22:00 identik 100% dengan facts.ts", async ({
    page,
    request,
  }) => {
    // 1. Bab 8 (09:00 Sleman)
    await page.goto("/tur/8?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 8 / 20"
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const bab8Api = (await (await request.get("/api/v1/tour/facts/8")).json()) as {
      facts: Record<string, number | string>;
    };
    const slemanAffectedStr = Number(bab8Api.facts.slemanAffected).toLocaleString(
      "id-ID"
    );
    const slemanDisplacedStr = Number(bab8Api.facts.slemanDisplaced).toLocaleString(
      "id-ID"
    );

    await expect(page.getByTestId("tour-narrative-box")).toContainText(
      slemanAffectedStr
    );
    await expect(page.getByTestId("tour-narrative-box")).toContainText(
      slemanDisplacedStr
    );

    const frame8 = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame8.getByTestId("impact-affected")).toContainText(
      slemanAffectedStr
    );
    await expect(frame8.getByTestId("impact-displaced")).toContainText(
      slemanDisplacedStr
    );

    // 2. Bab 14 (13:00 Gabungan Sleman + Bantul)
    await page.goto("/tur/14?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 14 / 20"
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const bab14Api = (await (
      await request.get("/api/v1/tour/facts/14")
    ).json()) as {
      facts: Record<string, number | string>;
    };
    const combinedAffectedStr = Number(
      bab14Api.facts.combinedAffected
    ).toLocaleString("id-ID");
    const combinedDisplacedStr = Number(
      bab14Api.facts.combinedDisplaced
    ).toLocaleString("id-ID");

    await expect(page.getByTestId("tour-narrative-box")).toContainText(
      combinedAffectedStr
    );
    await expect(page.getByTestId("tour-narrative-box")).toContainText(
      combinedDisplacedStr
    );

    const frame14 = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame14.getByTestId("impact-affected")).toContainText(
      combinedAffectedStr
    );
    await expect(frame14.getByTestId("impact-displaced")).toContainText(
      combinedDisplacedStr
    );

    // 3. Bab 17 (15:00 Lazismu DIY)
    await page.goto("/tur/17?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 17 / 20"
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const bab17Api = (await (
      await request.get("/api/v1/tour/facts/17")
    ).json()) as {
      facts: Record<string, number | string>;
    };
    const cashFormatted = `Rp ${Number(bab17Api.facts.lazismuCashIdr).toLocaleString("id-ID")}`;

    await expect(page.getByTestId("tour-narrative-box")).toContainText(
      cashFormatted
    );
    const frame17 = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame17.getByTestId("lazismu-cash-in")).toContainText(
      cashFormatted
    );

    // 4. Bab 19 (19:00 SITREP #1 A-L & WA)
    await page.goto("/tur/19?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 19 / 20"
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    await expect(page.getByTestId("tour-narrative-box")).toContainText(
      combinedAffectedStr
    );
    const frame19 = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame19.getByTestId("sitrep-metric-affected")).toContainText(
      combinedAffectedStr
    );
    await expect(frame19.getByTestId("sitrep-metric-displaced")).toContainText(
      combinedDisplacedStr
    );
    const waText = await frame19.getByTestId("sitrep-wa-preview").innerText();
    expect(waText).toContain(combinedAffectedStr);
    expect(waText.length).toBeLessThanOrEqual(1500);

    // 5. Ringkasan 22:00 (/tur/ringkasan)
    await page.goto("/tur/ringkasan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible();
    await expect(page.getByTestId("summary-combined-affected")).toHaveText(
      combinedAffectedStr
    );
    await expect(page.getByTestId("summary-combined-displaced")).toHaveText(
      combinedDisplacedStr
    );
    await expect(page.getByTestId("summary-lazismu-cash")).toHaveText(
      cashFormatted
    );

    // Pastikan tidak ada fallback
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
  });
});
