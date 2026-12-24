import type { BrowserContext } from "playwright-core";
import { publicAssetFetch } from "./network";
/** No direct renderer network access, cookies, scripts, forms or private redirects. */
export async function protectExportResources(context: BrowserContext) {
  let count = 0;
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (
      request.method() !== "GET" ||
      !["image", "font", "stylesheet"].includes(request.resourceType()) ||
      ++count > 60
    ) {
      await route.abort();
      return;
    }
    try {
      const result = await publicAssetFetch(request.url());
      if (
        result.status !== 200 ||
        !/^(?:image\/|font\/|application\/(?:font|x-font|vnd\.ms-font)|text\/css)/i.test(
          result.type,
        )
      ) {
        await route.abort();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: result.type,
        body: result.bytes,
      });
    } catch {
      await route.abort();
    }
  });
}
