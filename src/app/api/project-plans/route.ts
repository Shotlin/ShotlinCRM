import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthContext } from '@/server/auth/config';
import { verifySameOrigin } from '@/server/http/security';
import { pool } from '@/server/db/client';
import {planState, type PlanEntry} from '@/features/deals/plan';

const fail=(error:string,status=400)=>NextResponse.json({error},{status});
export async function GET(req:NextRequest){
 const auth=await getAuthContext();
 if(!auth)return fail('Sign in first',401);
 const q=req.nextUrl.searchParams;
 const {rows}=await pool.query('SELECT s.*,p.title FROM project_plans s JOIN projects p ON p.id=s.project_id WHERE p.workspace_id=$1 AND (p.id=$2 OR p.client_id=$3)',[auth.workspaceId,q.get('project'),q.get('client')]);
 return NextResponse.json({plans:rows,owner:auth.role==='owner'},{headers:{'Cache-Control':'no-store'}});
}
const schema=z.discriminatedUnion('actionType',[
 z.object({actionType:z.literal('setup'),project:z.string(),monthly:z.number().int().positive().max(10000000),purchase:z.number().int().positive().max(10000000),gst:z.number().int().min(0).max(28)}),
 z.object({actionType:z.literal('record'),project:z.string(),version:z.number().int().nonnegative(),action:z.string(),reference:z.string().trim().min(3).max(160),date:z.string().date()})
]);
export async function POST(req:NextRequest){
 if(!verifySameOrigin(req))return fail('Invalid origin',403);
 const auth=await getAuthContext();
 if(auth?.role!=='owner')return fail('Owner access required',403);
 const parsed=schema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return fail('Check the amounts, date and reference.');
 const d=parsed.data;
 if(d.actionType==='setup'){
 const result=await pool.query('INSERT INTO project_plans(project_id,monthly,purchase,gst) SELECT id,$3,$4,$5 FROM projects WHERE workspace_id=$1 AND id=$2 ON CONFLICT DO NOTHING',[auth.workspaceId,d.project,d.monthly,d.purchase,d.gst]);
 return result.rowCount?NextResponse.json({ok:true}):fail('Plan already exists or project unavailable.',409);
 }
 const {rows}=await pool.query('SELECT s.history FROM project_plans s JOIN projects p ON p.id=s.project_id WHERE p.workspace_id=$1 AND p.id=$2',[auth.workspaceId,d.project]);
 const history:PlanEntry[]|undefined=rows[0]?.history;
 if(!history||history.length!==d.version||!planState(history).actions.includes(d.action))return fail('Refresh the plan and try again.',409);
 if(d.date>new Date(Date.now()+19800000).toISOString().slice(0,10)||d.date<(history.at(-1)?.date||''))return fail('Use an actual date in chronological order.');
 if(history.some(e=>e.reference===d.reference&&e.action===d.action))return fail('Reference already recorded.');
 const result=await pool.query('UPDATE project_plans s SET history=history || $1::jsonb FROM projects p WHERE p.id=s.project_id AND p.workspace_id=$2 AND p.id=$3 AND jsonb_array_length(history)=$4',[JSON.stringify([{action:d.action,date:d.date,reference:d.reference}]),auth.workspaceId,d.project,d.version]);
 return result.rowCount?NextResponse.json({ok:true}):fail('Plan changed. Refresh before recording.',409);
}
