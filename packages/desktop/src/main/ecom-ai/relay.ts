// AI 程序（ZCode CLI）启动的 MCP 进程：用 EcomPilot 自带的程序以 Node 方式运行一小段转发代码，
// 把标准输入输出原样转到主进程的管道（第一行先发口令）。转发代码只含 ASCII，经环境变量传入，避免命令行转义问题。
const RELAY_SOURCE = [
  'const net=require("net");',
  "const pipe=process.env.ECOMPILOT_MCP_PIPE,token=process.env.ECOMPILOT_MCP_TOKEN;",
  "const s=net.connect(pipe,()=>{s.write(token+String.fromCharCode(10));process.stdin.pipe(s);s.pipe(process.stdout);});",
  's.on("error",e=>{process.stderr.write("ELOT tools unavailable (is ELOT running?): "+e.message+String.fromCharCode(10));process.exit(1);});',
  's.on("close",()=>process.exit(0));',
  'process.stdin.on("end",()=>s.end());',
].join("");

export const ECOM_MCP_SERVER_NAME = "ecompilot";

/** 登记进 `<主目录>/.zcode/cli/config.json` 的 mcp.servers.ecompilot。 */
export function buildRelayServerConfig(input: {
  execPath: string;
  pipePath: string;
  token: string;
}) {
  return {
    type: "stdio" as const,
    command: input.execPath,
    args: ["-e", "eval(atob(process.env.ECOMPILOT_MCP_RELAY))"],
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      ECOMPILOT_MCP_PIPE: input.pipePath,
      ECOMPILOT_MCP_TOKEN: input.token,
      ECOMPILOT_MCP_RELAY: Buffer.from(RELAY_SOURCE, "utf8").toString("base64"),
    },
  };
}

export { RELAY_SOURCE };
