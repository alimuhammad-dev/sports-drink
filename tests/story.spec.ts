import { expect, test, type Page } from "@playwright/test";

const chapters = [
  "start",
  "explore",
  "anatomy",
  "liquid",
  "pour",
  "flavors",
  "finish",
];

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") errors.push(entry.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400)
      errors.push(`${response.status()} ${response.url()}`);
  });
  return errors;
}

async function scrollToChapter(page: Page, id: string) {
  const section = page.locator(`#${id}`);
  await section.evaluate((element) =>
    element.scrollIntoView({ behavior: "instant", block: "start" }),
  );
  await expect(section).toBeInViewport();
  await expect(
    page.locator('.chapter-rail [aria-current="step"]'),
  ).toHaveAttribute("href", "#" + id);
}

test("all seven chapters render and scroll in both directions", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  for (const id of chapters) await scrollToChapter(page, id);
  for (const id of [...chapters].reverse()) await scrollToChapter(page, id);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeLessThan(100);
  expect(errors).toEqual([]);
});

test("anchor navigation, finish CTA and keyboard skip link reach their destinations", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to the experience" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "The pour" })
    .click();
  await expect(page).toHaveURL(/#pour$/);
  await expect(page.locator("#pour h2")).toBeInViewport();
  await page
    .getByRole("link", { name: "Finish line", exact: true })
    .first()
    .click();
  await page.getByRole("link", { name: "Choose your flavor" }).click();
  await expect(page).toHaveURL(/#flavors$/);
  await expect(page.locator("#flavors h2")).toBeInViewport();
});

test("flavors respond to pointer and keyboard input", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/#flavors");
  await scrollToChapter(page, "flavors");
  for (const flavor of ["Blood Orange", "Blackcurrant", "Yuzu Lime"]) {
    const selector = page
      .locator("#flavors")
      .getByRole("button", {
        name: new RegExp(flavor.split(" ").join(".*"), "i"),
      });
    if (flavor === "Blackcurrant") {
      await selector.focus();
      await page.keyboard.press("Enter");
      await expect(selector).toBeFocused();
    } else {
      await selector.click();
    }
    await expect(selector).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator("#flavors button[aria-pressed=true]"),
    ).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test("reduced motion keeps chapters and navigation available on mobile", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  for (const id of chapters) {
    await scrollToChapter(page, id);
    await expect(
      page.locator(`#${id}`).getByRole("heading").first(),
    ).toBeInViewport();
  }
  expect(errors).toEqual([]);
});

test("WebGL unavailable retains product imagery and interaction", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (/webgl/.test(args[0])) return null;
      return Reflect.apply(original, this, args);
    } as typeof original;
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.images).some(
          (image) =>
            image.complete &&
            image.naturalWidth > 100 &&
            image.getBoundingClientRect().height > 100,
        ),
      ),
    )
    .toBe(true);
  await scrollToChapter(page, "flavors");
  const selector = page
    .locator("#flavors")
    .getByRole("button", { name: /Blood Orange/i });
  await selector.click();
  await expect(selector).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("tablet and compact mobile keep the live product and flavor controls usable", async ({
  page,
}) => {
  const errors = trackErrors(page);
  for (const size of [
    { width: 834, height: 1112 },
    { width: 360, height: 640 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/?debug");
    await expect(page.locator(".product-stage")).toHaveClass(/is-live/, {
      timeout: 30000,
    });
    if (size.width === 360) {
      const firstTransition = await page.locator("#explore").evaluate(
        (section) => (section as HTMLElement).offsetTop,
      );
      const canvas = page.locator("canvas[data-pose]");
      const samples = [[0.25, 0.09], [0.6, 0.68], [0.25, 0.09]];
      for (const [progress, turns] of samples) {
        await page.evaluate(
          (top) => scrollTo({ top, behavior: "instant" }),
          firstTransition * progress,
        );
        await expect.poll(async () => {
          const pose = await canvas.getAttribute("data-pose");
          return pose && JSON.parse(pose).turns;
        }).toBeCloseTo(turns, 2);
        const copy = page.locator(progress < 0.5 ? "#start .copy" : "#explore .copy");
        await expect(copy).toHaveCSS("clip-path", "none");
        const gap = await copy.evaluate((element) =>
          element.getBoundingClientRect().top -
          document.querySelector(".product-stage")!.getBoundingClientRect().bottom,
        );
        expect(gap).toBeCloseTo(12, 0);
        const drift = await copy.evaluate((element) => {
          const top = element.getBoundingClientRect().top;
          scrollBy({ top: 8, behavior: "instant" });
          return element.getBoundingClientRect().top - top;
        });
        expect(drift).toBeCloseTo(0, 1);
      }
    }
    await scrollToChapter(page, "flavors");
    await page.getByRole("button", { name: "Blackcurrant" }).click();
    await expect(page.locator(".flavor-notes")).toContainText("Dark berry");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(size.width);
  }
  expect(errors).toEqual([]);
});

test("a failed 3D download preserves the story and flavor choices", async ({
  page,
}) => {
  await page.route("**/assets/ProductScene-*.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await scrollToChapter(page, "flavors");
  await page.getByRole("button", { name: "Blood Orange" }).click();
  await expect(page.locator(".packshot")).toHaveAttribute(
    "src",
    "/product/blood-orange.webp",
  );
  await expect(page.locator(".product-stage")).not.toHaveClass(/is-live/);
});

test("resizing and refreshing a direct flavor link retains the current chapter", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.goto("/#flavors");
  await scrollToChapter(page, "flavors");
  const buttons = page.locator("#flavors button[aria-pressed]");
  await buttons.evaluateAll((elements) => {
    for (const index of [1, 2, 0, 1, 2])
      (elements[index] as HTMLButtonElement).click();
  });
  await expect(buttons.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".flavor-notes")).toContainText("Dark berry");
  await page.setViewportSize({ width: 430, height: 932 });
  await page.reload();
  await expect(page.locator("#flavors h2")).toBeInViewport();
  await expect(
    page.locator(".chapter-rail [aria-current=step]"),
  ).toHaveAttribute("href", "#flavors");
  expect(errors).toEqual([]);
});

test("full bottle turns and the pour follow scroll in both directions", async ({
  page,
}) => {
  await page.goto("/?debug");
  const canvas = page.locator("canvas[data-pose]");
  await expect(canvas).toBeVisible({ timeout: 30000 });
  const offsets = await page
    .locator("main section[id]")
    .evaluateAll((elements) =>
      elements.map((section) => section.getBoundingClientRect().top + scrollY),
    );
  async function poseAt(progress: number) {
    const chapter = Math.floor(progress);
    const y =
      offsets[chapter] +
      (progress - chapter) *
        ((offsets[chapter + 1] ?? offsets[chapter]) - offsets[chapter]);
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), y);
    await expect
      .poll(async () =>
        Math.abs(
          JSON.parse((await canvas.getAttribute("data-pose"))!).p - progress,
        ),
      )
      .toBeLessThan(0.015);
    return JSON.parse((await canvas.getAttribute("data-pose"))!);
  }
  const checkpoints = [
    [0, 0], [0.5, 0.5], [1, 1], [1.4, 1.5], [2, 2], [2.5, 2.5],
    [3, 3], [3.28, 3.5], [3.8, 4], [4, 4], [4.2, 4], [4.75, 4.5],
    [5, 5], [5.5, 5.5], [6, 6],
  ];
  const forward = [];
  for (const [p, turns] of checkpoints) {
    const pose = await poseAt(p);
    expect(pose.turns).toBeCloseTo(turns, 1);
    forward.push(pose);
  }
  expect(forward.some((frame) => frame.flow > 0)).toBe(true);
  for (const frame of forward.reverse()) {
    const back = await poseAt(frame.p);
    for (const key of ["position", "rotation", "camera"]) {
      for (let axis = 0; axis < 3; axis++)
        expect(back[key][axis]).toBeCloseTo(frame[key][axis], 2);
    }
    expect(back.fov).toBeCloseTo(frame.fov, 2);
    expect(back.turns).toBeCloseTo(frame.turns, 2);
    if (back.flow > 0) {
      for (let axis = 0; axis < 3; axis++)
        expect(back.streamStart[axis]).toBeCloseTo(back.mouth[axis], 3);
    }
  }
});

test("interrupted sleeve blending and context loss retain the selected artwork", async ({
  page,
}) => {
  await page.goto("/?debug#flavors");
  const canvas = page.locator("canvas[data-pose]");
  await expect(canvas).toBeVisible({ timeout: 30000 });
  await scrollToChapter(page, "flavors");
  const weights = async () =>
    JSON.parse((await canvas.getAttribute("data-pose"))!).weights as number[];
  await page.getByRole("button", { name: "Blood Orange" }).click();
  await expect.poll(async () => (await weights())[1]).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Blackcurrant" }).click();
  await expect
    .poll(async () => (await weights())[2], { timeout: 12000 })
    .toBeGreaterThan(0.998);
  await canvas.evaluate((el) =>
    (el as HTMLCanvasElement)
      .getContext("webgl2")!
      .getExtension("WEBGL_lose_context")!
      .loseContext(),
  );
  await expect(page.locator(".product-stage")).not.toHaveClass(/is-live/);
  await expect(page.locator(".packshot")).toHaveAttribute(
    "src",
    "/product/blackcurrant.webp",
  );
  await page.getByRole("button", { name: "Yuzu Lime" }).click();
  await expect(page.locator(".packshot")).toHaveAttribute(
    "src",
    "/product/yuzu-lime.webp",
  );
});

test("chapter index, headers and copy fit the campaign viewport matrix", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [430, 932],
    [390, 844],
    [375, 812],
    [360, 800],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    for (const id of chapters) {
      const fits = await page.locator("#" + id).evaluate((element) => {
        element.scrollIntoView({ behavior: "instant" });
        const rect = element.querySelector(".copy")!.getBoundingClientRect();
        const mast = document.querySelector(".mast")!.getBoundingClientRect();
        const footer = document
          .querySelector(".transport")!
          .getBoundingClientRect();
        return (
          rect.top >= mast.bottom &&
          rect.bottom <= footer.top + 1 &&
          document.documentElement.scrollWidth === innerWidth
        );
      });
      expect(fits, id + " at " + width + "x" + height).toBe(true);
    }
  }
  await page.getByRole("button", { name: "Chapter index" }).click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: /The pour/i })
    .click();
  await expect(page.locator("#pour h2")).toBeInViewport();
});
