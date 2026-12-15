import { handleApi } from "../../../server/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function dispatch(request: Request, context: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await context.params;
  return handleApi(request, path.join("/"));
}

export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
