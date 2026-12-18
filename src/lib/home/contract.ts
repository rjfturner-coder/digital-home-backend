import {MCP_TOOL_SPECS} from '../mcp/tools/catalog.ts';
export type MigrationRecord={repo:string;name:string;checksum:string|null;applied_at:string};
export type BuildManifest={version:string|null;commit:string|null;built_at:string;known_migrations:string[]};
export function homeContract(manifest:BuildManifest|null,history:MigrationRecord[]|null,safeMode:boolean|null){
 return {
  format:'home_contract_v1',version:manifest?.version??null,build:{sha:manifest?.commit??null,time:manifest?.built_at??null},
  capabilities:{crm:false,content:true,analytics:false,agent_keys:true,mcp:true,approvals:true,money:false,events:true},
  safe_mode:safeMode,
  module_schema:{
   approvals:history===null?null:history.some(r=>r.repo==='backend'&&r.name==='008_agent_approvals.sql'),
   agent_keys:history===null?null:history.some(r=>r.repo==='backend'&&r.name==='004_agent_keys.sql'),
   events:history===null?null:history.some(r=>r.repo==='backend'&&r.name==='005_home_events.sql'),
   money:history===null?null:history.some(r=>r.repo==='backend'&&r.name==='006_money.sql'),
   payment_receipts:history===null?null:history.some(r=>r.repo==='backend'&&r.name==='007_payment_receipts.sql'),
  },
  migrations:{known:manifest?.known_migrations??[],applied:history},
  guide:'/api/home/guide',
 };
}
export const HOME_GUIDE={
 format:'home_guide_v1',
 authentication:'Existing admin session or signed API key. Existing env keys retain their signing mode. New minted keys self-sign and are restricted to explicitly reviewed routes; unknown routes are refused.',
 mcp:{path:'/api/mcp',authentication:'Bearer scoped key over HTTPS. Signed HTTP remains unchanged.',tools:MCP_TOOL_SPECS.map(t=>({name:t.name,scopes:t.scopes,approval:t.approval}))},
 routes:[
  {method:'GET',path:'/api/agent/actions',scope:'owner session or signed master only',purpose:'Review proposed actions through the owner connection in Buzz.',approval:'none'},
  {method:'POST',path:'/api/agent/actions/{id}',scope:'owner session or signed master only',purpose:'Carry out the owner’s explicit approve/reject decision for this proposal; approval executes once and can trigger active workflows.',approval:'owner'},
  {method:'GET',path:'/api/agent/actions/{id}',scope:'owner session or signed master only',purpose:'Read the full proposal and explain its effects before requesting the owner’s decision in Buzz.',approval:'none'},
  {method:'GET',scope:'settings:read',path:'/api/home',purpose:'Installed version, capabilities and actual migration history.',approval:'none'},
  {method:'GET',scope:'settings:read',path:'/api/home/guide',purpose:'This candidate’s agent route guide.',approval:'none'},
  {method:'GET',path:'/api/events',scope:'events:read',purpose:'Settled activity feed; since cursor, action prefix, lead_id and limit.',approval:'none'},
  {method:'GET',path:'/api/events/stats',scope:'events:read',purpose:'Counts of recorded actions over 24 hours and 7 days.',approval:'none'},
  ...['GET','POST','DELETE'].map(method=>({method,path:'/api/settings/agent-keys',scope:'owner only',purpose:'List, mint or revoke a scoped key. Never log a mint response.',approval:'owner'})),
 ],
 coverage:'Discovery, events and key management (Client Sites build: CRM, Analytics and Money are not included). Capabilities mean code is present, not that migrations or payment setup are complete. Other legacy routes remain available to existing credentials; other scoped HTTP access remains restricted; MCP exposes reviewed tools and owner decisions use the owner-authorised signed HTTP connection in Buzz; no Approvals page is bundled.',
};
