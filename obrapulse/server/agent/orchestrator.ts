import {
  JIT_ALLOWED_TOOLS,
  JIT_CONTROL_AGENT_INFO,
  JIT_SYSTEM_PROMPT,
  runJitControlAgent,
  type AgentRunResult,
  type JitAgentInput,
} from './jit-control-agent.ts';
import {
  GATEKEEPER_ALLOWED_TOOLS,
  GATEKEEPER_DTE_AGENT_INFO,
  GATEKEEPER_SYSTEM_PROMPT,
  extractDte52WithVision,
  runGatekeeperDteAgent,
  type ExtractedDte52,
  type GatekeeperInput,
  type GatekeeperRunResult,
} from './gatekeeper-dte-agent.ts';

export const AGENTS_CATALOG = [JIT_CONTROL_AGENT_INFO, GATEKEEPER_DTE_AGENT_INFO] as const;

export {
  JIT_ALLOWED_TOOLS,
  JIT_CONTROL_AGENT_INFO,
  JIT_SYSTEM_PROMPT,
  runJitControlAgent,
  GATEKEEPER_ALLOWED_TOOLS,
  GATEKEEPER_DTE_AGENT_INFO,
  GATEKEEPER_SYSTEM_PROMPT,
  extractDte52WithVision,
  runGatekeeperDteAgent,
  type AgentRunResult,
  type JitAgentInput,
  type ExtractedDte52,
  type GatekeeperInput,
  type GatekeeperRunResult,
};
