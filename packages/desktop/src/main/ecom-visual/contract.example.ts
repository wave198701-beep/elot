/**
 * ecom-visual 标准调用示例：按出图方式（本机直连 / 团队服务器）组装主图生成服务。
 */
import {
  createBailianClient,
  createOverlayRenderer,
  createVisualRoute,
  createVisualService,
  createVisualSettings,
  openVisualJobs,
  visualDbPath,
  type RunInPage,
  type SecretBox,
  type TeamSession,
} from "./index.js";

export function exampleEcomVisual(
  dataDir: string,
  box: SecretBox,
  runInPage: RunInPage,
  session: () => Promise<TeamSession | null>,
) {
  const settings = createVisualSettings({ dataDir: () => dataDir, box });
  const jobs = openVisualJobs(visualDbPath(dataDir));
  const route = createVisualRoute({
    dataDir: () => dataDir,
    session,
    ping: async (serverUrl) => (await fetch(`${serverUrl}/api/health`)).ok,
  });
  return createVisualService({
    dataDir: () => dataDir,
    settings,
    jobs: () => jobs,
    providers: { bailian: createBailianClient({ fetch }) },
    overlay: createOverlayRenderer({ fontFile: () => null, runInPage }),
    route,
    now: () => new Date(),
    randomId: () => crypto.randomUUID(),
    emit: () => {},
  });
}
