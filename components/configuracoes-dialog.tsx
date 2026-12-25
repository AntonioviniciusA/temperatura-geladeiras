"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ShieldCheck, LockKeyhole, Database, AlertTriangle, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";

type Config = { mestreConfigurada:boolean; historicoDias:number|null; logsDias:number|null; historicoDesde:string|null; historicoInicio?:string|null };
type Acao = "cadastrarMestre"|"alterarMestre"|"alterarAcesso"|"retencao";
async function requisitar(body?:unknown) {
  const res=await fetch("/api/configuracoes",body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {cache:"no-store"});
  const dados=await res.json();
  if(!res.ok) throw new Error(dados.error || "Não foi possível completar a operação.");
  return dados;
}
function SenhaForm({acao,mestre,disabled,onSucesso,onOcupado}:{acao:Acao;mestre:boolean;disabled:boolean;onSucesso:()=>void;onOcupado:(v:boolean)=>void}) {
  const [anterior,setAnterior]=useState("");
  const [nova,setNova]=useState("");
  const [confirmacao,setConfirmacao]=useState("");
  const [erro,setErro]=useState("");
  const [ocupado,setOcupado]=useState(false);
  const {toast}=useToast();
  async function enviar(e:React.FormEvent) {
    e.preventDefault();
    if(ocupado||disabled)return;
    setErro("");
    if(nova!==confirmacao){setErro("As novas senhas não coincidem.");return;}
    setOcupado(true);onOcupado(true);
    try {
      const result=await requisitar({acao,senhaAnterior:anterior,novaSenha:nova});
      setAnterior("");setNova("");setConfirmacao("");
      toast({title:acao==="cadastrarMestre"?"Senha mestre cadastrada":"Senha alterada",description:result.relogin?"Entre novamente com a nova senha.":undefined});
      if(result.relogin){window.location.reload();return;}
      onSucesso();
    }catch(e){setErro(e instanceof Error?e.message:"Erro ao salvar.");}
    finally{setOcupado(false);onOcupado(false);}
  }
  return <form onSubmit={enviar} className="space-y-3">
    <div><Label htmlFor={acao+"-anterior"}>{mestre && acao==="alterarMestre"?"Senha mestre atual":"Senha de acesso atual"}</Label>
      <Input id={acao+"-anterior"} type="password" required autoComplete="current-password" value={anterior} onChange={e=>setAnterior(e.target.value)} disabled={ocupado||disabled} className="h-11 mt-1" /></div>
    <div><Label htmlFor={acao+"-nova"}>Nova {mestre?"senha mestre":"senha de acesso"}</Label>
      <Input id={acao+"-nova"} type="password" required minLength={8} maxLength={256} autoComplete="new-password" value={nova} onChange={e=>setNova(e.target.value)} disabled={ocupado||disabled} className="h-11 mt-1" /></div>
    <div><Label htmlFor={acao+"-confirmar"}>Confirmar nova senha</Label>
      <Input id={acao+"-confirmar"} type="password" required minLength={8} maxLength={256} autoComplete="new-password" value={confirmacao} onChange={e=>setConfirmacao(e.target.value)} disabled={ocupado||disabled} className="h-11 mt-1" /></div>
    {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
    <Button type="submit" disabled={ocupado||disabled} className="w-full h-11">{ocupado&&<Loader2 className="animate-spin"/>}{acao==="cadastrarMestre"?"Cadastrar senha mestre":"Salvar nova senha"}</Button>
  </form>
}
function Periodo({id,label,valor,setValor,disabled}:{id:string;label:string;valor:string;setValor:(v:string)=>void;disabled:boolean}) {
  return <div className="space-y-1"><Label htmlFor={id}>{label}</Label>
    <div className="flex gap-2 items-center"><Input id={id} type="number" required min={1} max={36500} step={1} value={valor==="ilimitado"?"":valor} disabled={disabled||valor==="ilimitado"} onChange={e=>setValor(e.target.value)} placeholder="Dias" className="h-11"/>
      <span className="text-sm text-muted-foreground">dias</span></div>
    <label className="flex items-center gap-2 min-h-10 text-sm"><input type="checkbox" checked={valor==="ilimitado"} disabled={disabled} onChange={e=>setValor(e.target.checked?"ilimitado":"365")} className="size-4 accent-primary"/> Guardar por tempo indeterminado</label>
  </div>
}
export function ConfiguracoesDialog({open,onClose,onAtualizar,children}:{children:ReactNode;open:boolean;onClose:()=>void;onAtualizar:()=>Promise<void>}) {
  const [config,setConfig]=useState<Config|null>(null);
  const [loading,setLoading]=useState(false);
  const [erro,setErro]=useState("");
  const [secao,setSecao]=useState<"mestre"|"acesso"|"retencao">("mestre");
  const [historico,setHistorico]=useState("");
  const [logs,setLogs]=useState("");
  const [senha,setSenha]=useState("");
  const [confirmar,setConfirmar]=useState(false);
  const [ocupado,setOcupado]=useState(false);
  const {toast}=useToast();
  async function carregar() {
    setLoading(true);setErro("");
    try { const c:Config=await requisitar();setConfig(c);setHistorico(c.historicoDias?.toString()??"ilimitado");setLogs(c.logsDias?.toString()??"ilimitado"); }
    catch(e){setErro(e instanceof Error?e.message:"Erro ao carregar.");}
    finally{setLoading(false);}
  }
  useEffect(()=>{if(open){setSecao("mestre");setSenha("");setConfirmar(false);void carregar();}},[open]);
  async function salvarRetencao(e:React.FormEvent) {
    e.preventDefault();if(ocupado||!confirmar)return;setOcupado(true);setErro("");
    try {
      await requisitar({acao:"retencao",senhaAnterior:senha,historicoDias:historico==="ilimitado"?null:Number(historico),logsDias:logs==="ilimitado"?null:Number(logs),confirmar});
      setSenha("");setConfirmar(false);
      await onAtualizar();await carregar();
      toast({title:"Retenção atualizada",description:"A limpeza segue os novos períodos."});
    }catch(e){setErro(e instanceof Error?e.message:"Erro ao salvar retenção.");}
    finally{setOcupado(false);}
  }
  return <Dialog open={open} onOpenChange={v=>{if(!v&&!ocupado)onClose();}}>
    <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
      <DialogHeader><DialogTitle>Configurações</DialogTitle><DialogDescription>Notificações, segurança e retenção de dados.</DialogDescription></DialogHeader>
      {children}
      {loading&&<div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin"/> Carregando...</div>}
      {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
      {config&&!loading&&<>
        <div className="grid grid-cols-3 gap-1 bg-secondary/50 rounded-lg p-1">
          {([["mestre","Senha mestre",ShieldCheck],["acesso","Acesso",LockKeyhole],["retencao","Retenção",Database]] as const).map(([id,label,Icon])=><button type="button" key={id} disabled={ocupado} onClick={()=>{setSecao(id);setErro("");setSenha("");setConfirmar(false);}} className={`flex flex-col items-center gap-1 rounded-md p-2 text-xs font-medium min-h-14 ${secao===id?"bg-background shadow-sm text-primary":"text-muted-foreground"}`} aria-pressed={secao===id}><Icon className="size-5"/>{label}</button>)}
        </div>
        {secao==="mestre"&&<section className="space-y-3">
          <h3 className="font-semibold">{config.mestreConfigurada?"Alterar senha mestre":"Cadastrar senha mestre"}</h3>
          <p className="text-sm text-muted-foreground">{config.mestreConfigurada?"Já existe uma senha mestre. Informe a atual para substituí-la.":"Cadastre uma única senha mestre para autorizar estimativas e alterações de retenção. Guarde-a em local seguro; não haverá recadastro sem a senha atual."}</p>
          <SenhaForm key={String(config.mestreConfigurada)} acao={config.mestreConfigurada?"alterarMestre":"cadastrarMestre"} mestre disabled={ocupado} onOcupado={setOcupado} onSucesso={()=>void carregar()}/>
        </section>}
        {secao==="acesso"&&<section className="space-y-3">
          <h3 className="font-semibold">Alterar senha de acesso</h3>
          <p className="text-sm text-muted-foreground">Todos os dispositivos precisarão entrar novamente com a nova senha. A senha mestre não será alterada.</p>
          <SenhaForm acao="alterarAcesso" mestre={false} disabled={ocupado} onOcupado={setOcupado} onSucesso={()=>void carregar()}/>
        </section>}
        {secao==="retencao"&&<form onSubmit={salvarRetencao} className="space-y-4">
          <h3 className="font-semibold">Retenção de dados</h3>
          {config.historicoInicio&&<p className="text-sm text-muted-foreground">Início fixo do histórico: {new Date(config.historicoInicio).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}. O prazo em dias pode restringir ainda mais esse período.</p>}
          <Periodo id="historico-dias" label="Histórico de temperaturas" valor={historico} setValor={v=>{setHistorico(v);setConfirmar(false);}} disabled={ocupado}/>
          <Periodo id="logs-dias" label="Logs de atividades" valor={logs} setValor={v=>{setLogs(v);setConfirmar(false);}} disabled={ocupado}/>
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"><AlertTriangle className="size-5 shrink-0 text-destructive"/><span>Dados mais antigos que o prazo escolhido serão excluídos definitivamente na limpeza automática. Exporte o histórico antes de reduzir o prazo.</span></div>
          {!config.mestreConfigurada?<p className="text-sm text-muted-foreground">Cadastre a senha mestre primeiro.</p>:<>
            <label className="flex gap-2 items-start min-h-10 text-sm"><input type="checkbox" checked={confirmar} onChange={e=>setConfirmar(e.target.checked)} disabled={ocupado} className="mt-1 size-4 accent-primary"/> Confirmo os prazos e a exclusão dos dados vencidos.</label>
            <div><Label htmlFor="retencao-senha">Senha mestre</Label><Input id="retencao-senha" type="password" required value={senha} onChange={e=>setSenha(e.target.value)} autoComplete="current-password" className="mt-1 h-11" disabled={ocupado}/></div>
            <Button disabled={ocupado||!confirmar||!senha} type="submit" className="w-full h-11">{ocupado?"Salvando…":"Salvar retenção"}</Button>
          </>}
        </form>}
      </>}
    </DialogContent>
  </Dialog>
}
