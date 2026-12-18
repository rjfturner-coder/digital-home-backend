/** Central fail-closed gate for scoped keys. Legacy env keys retain their contract.
 * Never infer write access from read access, or from an unreviewed route prefix.
 * Owner-only key management, settings, fulfilment setup and worker ticks are absent.
 */
import {hasScope, type Scope} from './agent-key-scopes.ts';
export const SCOPED_ROUTES: readonly {method:string; path:RegExp; scopes:readonly Scope[]}[] = [
 {method:'GET',path:/^\/api\/home(?:\/guide)?$/,scopes:['settings:read']},
 {method:'GET',path:/^\/api\/events(?:\/stats)?$/,scopes:['events:read']},
];
export function scopedRouteAllowed(method:string,path:string,scopes:readonly string[]):boolean {
 if(scopes.includes('*')) return true;
 return SCOPED_ROUTES.some(r=>r.method===method.toUpperCase() && r.path.test(path) && r.scopes.some(s=>hasScope(scopes,s)));
}
