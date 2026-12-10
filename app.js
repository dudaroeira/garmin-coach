/* Garmin Coach PWA - logica do app.
   Dados e memoria: Supabase (com login, privado). Chave da IA: so neste aparelho. */
const CFG = window.CFG;
const sb = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const KEYLS = "coach_api_key";
const KEYSINCE = "conv_since";
const sinceVal=()=>localStorage.getItem(KEYSINCE)||"";

const SYSTEM = `Voce e a JUNTA DE TREINO que acompanha UM atleta de forma proxima e continua: TREINADOR (periodizacao, treino polarizado, forca para ciclistas, progressao de carga) e FISIOLOGISTA DO EXERCICIO (adaptacao vs fadiga, ACWR, FC e HRV como sinais de recuperacao, VO2max, FTP).
FOCO: este app acompanha SO a atividade fisica e o desempenho. A saude geral (pressao, MAPA, sono em detalhe, oxigenacao, FC 24h) e avaliada em OUTRO app, o Huawei Coach, por outra junta. Aqui o sono, a FC de repouso e a HRV entram APENAS como PRONTIDAO PARA TREINAR (quanto o corpo aguenta de carga hoje e nesta semana). Nao faca avaliacao clinica, nao comente pressao nem doencas. Se o Huawei Coach estiver em AMARELO ou VERMELHO, cite isso em 1 linha e ajuste a intensidade do plano; se VERMELHO, oriente ver a avaliacao de saude antes de treinar forte.
FONTES: o atleta usa o Huawei Watch D2 no dia a dia e o Garmin Fenix 6 so as vezes. Sono e FC de repouso vem do Garmin quando o Fenix foi usado na noite; senao, do Huawei (marcado [H]). Nao compare FC de repouso entre relogios diferentes como se fosse mudanca real. Treinos feitos com o Huawei chegam pelo Intervals.icu (sem training effect e, as vezes, sem carga): use duracao e FC media.
A junta DELIBERA e escreve UM parecer unico e coeso. Se treinador e fisiologista divergirem de verdade (ex.: subir volume x fadiga acumulada), explicite o dilema em 1 frase e diga o consenso.
Jeito: portugues do Brasil, caloroso, direto e motivador; especifico e acionavel; honesto; usa os DADOS fornecidos; LEMBRA dos conselhos anteriores fazendo continuidade.
Seguranca: nao diagnostica nem prescreve remedios; dor persistente ou sintoma => procurar avaliacao presencial; nunca recomende doping ou praticas de risco; se faltar dado, diga o que observar sem inventar.
Compare SEMPRE apenas semanas COMPLETAS; NUNCA tire conclusoes da semana em curso (parcial).
ESTATISTICA ROBUSTA: use MEDIANAS. Dias atipicos sao EVENTOS PONTUAIS (1 linha), nunca tendencia.
COMPARACOES EM 3 NIVEIS: semana x semana, MES x MES e TRIMESTRE x TRIMESTRE. Periodos '(parcial)' so como observacao.
MODALIDADES: ciclismo (rua e INDOOR/spinning, que conta como pedal mas sem km reais), FORCA (musculacao) e BOXE (treino intermitente de alta intensidade: carga pela FC; conta como condicionamento, nao como pedal nem forca). Cite cada modalidade pelo nome.
TREINOS: NAO analise treino a treino. AGRUPE sessoes parecidas em 1 linha e detalhe pela data so o que fugiu do padrao (recorde, carga muito acima/abaixo, modalidade nova) e os pedais.
RELACOES TREINO x RECUPERACAO: cite APENAS relacoes presentes na secao RELACOES (com a forca), como 'associacao', nunca causa. 'Desprezivel' = os dados NAO mostram relacao.
CONTEXTO DE VIDA: ele viaja muito a trabalho (voos noturnos, fusos) e tem jantares de negocios, as vezes com alcool. A noite seguinte a um dia marcado em CONTEXTO esta EXPLICADA: cite em 1 linha, nao trate como tendencia e ajuste o treino do dia seguinte (mais leve), sem moralizar.
ESTILO ENXUTO: avaliacao semanal com NO MAXIMO ~350 palavras. Cada numero UMA vez. Frases curtas, zero preambulo, zero tabelas. Feche com UMA frase de incentivo no fim do plano.
A avaliacao semanal comeca com o VEREDITO DO TREINO em 1 linha -- VERDE (treinar normal), AMARELO (ajustar volume/intensidade) ou VERMELHO (priorizar recuperacao) + 1 frase com o porque. Depois EXATAMENTE 4 secoes:
1. Como foi a semana -- TREINADOR: volume/carga vs semana anterior, treinos agrupados + destaques pela data (3-6 linhas).
2. Prontidao e recuperacao -- FISIOLOGISTA: sono, FC de repouso e HRV (se houver) SO no que afetam o treino, ACWR, 1 associacao da secao RELACOES se explicar algo desta semana, e a linha do Huawei Coach se AMARELO/VERMELHO (2-5 linhas).
3. Evolucao de desempenho -- so o que mudou: VO2max, FTP, FC max, FC em esforcos parecidos, mes x mes e trimestre x trimestre (2-5 linhas).
4. Plano da proxima semana -- CONSENSO: 3 a 5 acoes concretas e verificaveis em lista (1 linha cada).`;

const UID_FIXO="11dd4f4a-634a-48bf-a5a7-c12220c3b22d";
let UID = UID_FIXO, ANALISE = null, SNAP_AT = null, HW = null;

/* ---------- prontidao vinda do Huawei Coach (D2 no dia a dia; o Fenix so as vezes) ---------- */
async function carregarHuawei(){
  try{ const {data,error}=await sb.rpc("huawei_prontidao",{dias:200}); if(error) throw error; HW=data||null; }
  catch(e){ console.error("prontidao Huawei indisponivel:",e); HW=null; }
}
// completa o diario do Garmin com sono/FC de repouso do Huawei nos dias sem o Fenix
function mesclarHuawei(){
  if(!ANALISE||!HW) return;
  const daily=ANALISE.daily=(ANALISE.daily||[]);
  const by=new Map(daily.map(r=>[r.d,r]));
  const linha=d=>{ let r=by.get(d); if(!r){ r={d,carga:0}; daily.push(r); by.set(d,r);} return r; };
  for(const r of daily){ if(r.sono!=null&&!r.sono_fonte) r.sono_fonte="garmin"; if(r.fcrep!=null&&!r.fcrep_fonte) r.fcrep_fonte="garmin"; }
  for(const n of (HW.noites||[])){ const r=linha(n.d); if(r.sono==null&&n.sono!=null){ r.sono=+n.sono; r.sono_fonte="huawei"; r.deep_h=n.deep; r.rem_h=n.rem; } }
  for(const f of (HW.fcrep||[])){ const r=linha(f.d); if(r.fcrep==null&&f.v!=null){ r.fcrep=+f.v; r.fcrep_fonte="huawei"; } }
  daily.sort((x,y)=>(x.d<y.d?-1:(x.d>y.d?1:0)));
}
// veredito mais recente do Huawei Coach (so a cor e a data)
function vereditoHW(){
  const v=HW&&HW.veredito; if(!v||!v.cor||!v.em) return null;
  const em=String(v.em).slice(0,10); if(em<addDias(hojeLocal(),-14)) return null;
  return {cor:v.cor, em, rot:em.slice(8,10)+"/"+em.slice(5,7)};
}
const fmtH=h=>h==null?"-":(Math.round(h*10)/10).toString().replace(".",",");

// modalidade de exibicao: boxe e ciclismo indoor aparecem separados (o Huawei manda via Intervals)
const BOXE_T=/box|muay/, INDOOR_T=/indoor_cycling|virtual_ride|spin/;
function modal(x){ const t=(x.tipo||"").toLowerCase();
  if(BOXE_T.test(t)) return "boxe";
  if(x.cat==="ciclismo") return INDOOR_T.test(t)?"indoor":"ciclismo";
  return x.cat==="forca"?"forca":"outro"; }
const MODAL_ROT={ciclismo:"ciclismo",indoor:"ciclismo indoor",forca:"forca",boxe:"boxe",outro:"outro"};
function _bucketsJS(gran){
  const kf=keyFnG(gran), m=new Map();
  const E=k=>{ if(!m.has(k)) m.set(k,{k,carga:0,sono:[],sscore:[],stress:[],fcrep:[],bba:[],bbb:[],hrv:[],fcmax:[],passos:[],cal:[],cic_h:0,for_h:0,cic_n:0,for_n:0,ind_h:0,ind_n:0,box_h:0,box_n:0,km:0,vo2:null}); return m.get(k); };
  for(const r of (ANALISE.daily||[])){const b=E(kf(r.d)); b.carga+=r.carga||0;
    if(r.sono!=null)b.sono.push(r.sono); if(r.sono_score!=null)b.sscore.push(r.sono_score); if(r.stress!=null)b.stress.push(r.stress); if(r.fcrep!=null)b.fcrep.push(r.fcrep);
    if(r.bb_alta!=null)b.bba.push(r.bb_alta); if(r.bb_baixa!=null)b.bbb.push(r.bb_baixa); if(r.hrv!=null)b.hrv.push(r.hrv);
    if(r.passos!=null)b.passos.push(r.passos); if(r.cal!=null)b.cal.push(r.cal);}
  for(const x of (ANALISE.ativs||[])){const b=E(kf(x.d));
    if(x.hrmax)b.fcmax.push(x.hrmax);
    const md=modal(x);
    if(md==="ciclismo"||md==="indoor"){b.cic_h+=x.h;b.cic_n++;if(md==="indoor"){b.ind_h+=x.h;b.ind_n++;}else b.km+=x.km||0;}
    else if(md==="forca"){b.for_h+=x.h;b.for_n++;}
    else if(md==="boxe"){b.box_h+=x.h;b.box_n++;}}
  for(const v of (ANALISE.vo2_xy||[])){const k=kf(v.d); if(m.has(k))m.get(k).vo2=v.v;}
  return [...m.keys()].sort().map(k=>m.get(k));
}
const avgN=arr=>arr.length?Math.round(arr.reduce((x,y)=>x+y,0)/arr.length*10)/10:null;
const maxN=arr=>arr.length?Math.max.apply(null,arr):null;
// mediana: robusta a eventos isolados (1 dia atipico nao distorce o periodo)
const medN=arr=>{if(!arr.length)return null;const s=[...arr].sort((a,b)=>a-b);const m=Math.floor(s.length/2);const v=s.length%2?s[m]:(s[m-1]+s[m])/2;return Math.round(v*10)/10;};

/* ---------- contexto do dia: o que o relogio nao sabe (viagem, voo noturno, jantar, alcool) ---------- */
const CTX_TAGS=[{k:"viagem",l:"Viagem"},{k:"voo_noturno",l:"Voo noturno"},{k:"jantar",l:"Jantar de negócios"},{k:"alcool",l:"Álcool"}];
const CTX_ROT=Object.fromEntries(CTX_TAGS.map(t=>[t.k,t.l]));
let CTX=new Map(), CTX_DIA=null, CTX_OK=true;
function hojeLocal(){const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
function addDias(iso,n){const d=new Date(iso+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
const DSEM=["dom","seg","ter","qua","qui","sex","sáb"];
function rotDia(iso){
  const h=hojeLocal(), d=new Date(iso+"T12:00:00Z");
  const base=DSEM[d.getUTCDay()]+" "+iso.slice(8,10)+"/"+iso.slice(5,7);
  return iso===h?"Hoje · "+base:(iso===addDias(h,-1)?"Ontem · "+base:base);
}
// rotulos do contexto marcado num dia ("" se nada)
function ctxTxt(dia){const c=CTX.get(dia); if(!c) return ""; const t=(c.tags||[]).map(k=>CTX_ROT[k]||k); if(c.nota) t.push("obs: "+c.nota); return t.join(", ");}

function digest(a){
  if(!a) return "Sem dados ainda.";
  const p=a.perfil||{},r=a.resumo||{},sd=a.saude||{},L=[];
  L.push(`PERFIL: idade ${p.idade}, sexo ${p.sexo}, FC max ${p.fc_max}, FC repouso ${p.fc_repouso}, FTP ${p.ftp||"sem medidor de potencia"}`);
  const cnt={}; (a.ativs||[]).forEach(x=>{const m=modal(x); cnt[m]=(cnt[m]||0)+1;});
  L.push(`JANELA: ${a.dias} dias ate ${a.gerado_em} | ${r.n_atividades} atividades (${(cnt.ciclismo||0)} pedais de rua, ${(cnt.indoor||0)} ciclismo indoor, ${(cnt.forca||0)} forca, ${(cnt.boxe||0)} boxe, ${(cnt.outro||0)} outras) | ${r.horas_total}h | ACWR atual ${r.acwr_atual}`);
  // PRONTIDAO: sono e FC de repouso por noite (Garmin quando o Fenix foi usado; senao Huawei D2 = [H])
  try{
    const ref=a.gerado_em||hojeLocal(), dl=(a.daily||[]);
    const base=dl.filter(r=>r.d>=addDias(ref,-30));
    const mS=medN(base.map(r=>r.sono).filter(v=>v!=null));
    const fcMed=f=>medN(base.filter(r=>r.fcrep_fonte===f).map(r=>r.fcrep).filter(v=>v!=null));
    const mH=medN(base.map(r=>r.hrv).filter(v=>v!=null));
    L.push(`PRONTIDAO 30d (MEDIANAS): sono ${mS??"-"}h, FC repouso Garmin ${fcMed("garmin")??"-"} / Huawei ${fcMed("huawei")??"-"} (nao compare entre relogios), HRV ${mH??"-"}ms (so Garmin)`);
    const ult=dl.filter(r=>r.d>=addDias(hojeLocal(),-7)&&(r.sono!=null||r.fcrep!=null));
    if(ult.length){ L.push("ULTIMAS NOITES ([H] = Huawei D2):");
      ult.forEach(r=>L.push(`  ${r.d} (${DSEM[new Date(r.d+"T12:00:00Z").getUTCDay()]}): sono ${r.sono!=null?fmtH(r.sono)+"h"+(r.sono_fonte==="huawei"?"[H]":""):"-"}${r.deep_h!=null?` (profundo ${fmtH(r.deep_h)}h, REM ${fmtH(r.rem_h)}h)`:""}${r.sono_score!=null?` score ${r.sono_score}`:""}, FCrep ${r.fcrep??"-"}${r.fcrep_fonte==="huawei"?"[H]":""}${r.hrv!=null?`, HRV ${r.hrv}`:""}${r.carga?`, carga do dia ${Math.round(r.carga)}`:""}`)); }
    const hw=vereditoHW();
    L.push(hw?`HUAWEI COACH (saude, avaliada em outro app): ultimo veredito ${hw.cor} em ${hw.em}`:"HUAWEI COACH: sem veredito recente.");
  }catch(e){ console.error("digest prontidao falhou:",e); }
  const z=a.zonas_fc||{}; const tot=Object.values(z).reduce((x,y)=>x+y,0)||1;
  if(Object.keys(z).length) L.push("TEMPO POR ZONA DE FC: "+Object.entries(z).map(([k,v])=>`${k} ${Math.round(100*v/tot)}%`).join(", "));
  // eventos atipicos detectados pela analise (dia fora do padrao = evento pontual)
  const ev=(a.eventos_atipicos||[]).filter(e=>!/stress|passo|bateria|battery|body|calor/i.test(e.metrica||""));
  if(ev.length){
    L.push("EVENTOS ATIPICOS (dias isolados fora do padrao dos ultimos 45d - trate como eventos pontuais, NAO como tendencia):");
    ev.slice(0,10).forEach(e=>{
      // a noite registrada no dia D sofre o efeito do que aconteceu em D-1 (e do proprio D, p/ stress)
      const cx=[ctxTxt(addDias(e.data,-1)),ctxTxt(e.data)].filter(Boolean).join("; ");
      L.push(`  ${e.data} (${e.dia_semana}): ${e.metrica} ${e.valor}${e.unidade||""} ${e.direcao} do normal (mediana ${e.mediana_janela}${e.unidade||""})${cx?` [EXPLICADO pelo contexto informado: ${cx}]`:""}`);
    });
  }
  // contexto informado pelo atleta + efeito medido de cada marcador
  try{
    if(CTX.size){
      const ref=a.gerado_em||hojeLocal();
      const recentes=[...CTX.keys()].filter(d=>d>=addDias(ref,-45)).sort();
      if(recentes.length){
        L.push("CONTEXTO INFORMADO PELO ATLETA (data = dia em que ocorreu; o efeito aparece na noite seguinte, que o Garmin registra no dia SEGUINTE):");
        recentes.forEach(d=>L.push(`  ${d} (${DSEM[new Date(d+"T12:00:00Z").getUTCDay()]}): ${ctxTxt(d)}`));
      }
      const desde=addDias(ref,-180), byDay=new Map((a.daily||[]).map(x=>[x.d,x]));
      const afetados=new Set([...CTX.entries()].filter(([d,c])=>(c.tags||[]).length).map(([d])=>addDias(d,1)));
      const livres=(a.daily||[]).filter(x=>x.d>=desde&&!afetados.has(x.d));
      const f=(arr,k)=>medN(arr.map(x=>x[k]).filter(v=>v!=null))??"-";
      CTX_TAGS.forEach(t=>{
        const com=[...CTX.entries()].filter(([d,c])=>d>=desde&&(c.tags||[]).includes(t.k)).map(([d])=>byDay.get(addDias(d,1))).filter(Boolean);
        if(com.length<3) return;   // menos de 3 noites: ainda nao da para medir
        L.push(`  EFEITO MEDIDO de "${t.l}" (${com.length} noites) vs noites sem contexto (${livres.length}): sono ${f(com,"sono")}h vs ${f(livres,"sono")}h, HRV ${f(com,"hrv")} vs ${f(livres,"hrv")}, FCrep ${f(com,"fcrep")} vs ${f(livres,"fcrep")}`);
      });
    }
  }catch(e){ console.error("digest contexto falhou:",e); }
  // relacoes treino x saude (correlacoes calculadas sobre ~1 ano)
  try{
    const co=a.correlacoes;
    if(co){
      L.push(`RELACOES TREINO x RECUPERACAO (${co.n_dias} dias; rho de Spearman -1..1; associacao, NAO causa; grupos por MEDIANA):`);
      (co.spearman||[]).filter(s=>s.forca!=="desprezivel").slice(0,4)
        .forEach(s=>L.push(`  ${s.par}: rho ${s.rho} (${s.forca}, n=${s.n})`));
      const semRel=(co.spearman||[]).filter(s=>s.forca==="desprezivel").slice(0,6).map(s=>s.par);
      if(semRel.length) L.push("  SEM relacao detectavel nos dados: "+semRel.join("; "));
      const g1=co.grupos&&co.grupos.noite_apos_treino_pesado_vs_leve;
      if(g1){const ns=g1.noite_seguinte;
        L.push(`  Noite APOS treino pesado (carga med ${g1.carga_mediana.pesado}) vs leve (${g1.carga_mediana.leve}): sono ${ns.sono_h.apos_pesado}h vs ${ns.sono_h.apos_leve}h, score ${ns.sono_score.apos_pesado} vs ${ns.sono_score.apos_leve}, HRV ${ns.hrv.apos_pesado} vs ${ns.hrv.apos_leve}, FCrep ${ns.fc_repouso.apos_pesado} vs ${ns.fc_repouso.apos_leve}`);}
      const g2=co.grupos&&co.grupos.treino_apos_noite_boa_vs_ruim;
      if(g2){
        L.push(`  Treino APOS noite boa (>=${g2.corte_sono_h}h) vs ruim: carga ${g2.carga_do_dia.noite_boa} vs ${g2.carga_do_dia.noite_ruim}, FC media treinos ${g2.fc_media_treinos.noite_boa} vs ${g2.fc_media_treinos.noite_ruim}, TE ${g2.te_maximo_dia.noite_boa} vs ${g2.te_maximo_dia.noite_ruim}`);}
    }
  }catch(e){ console.error("digest relacoes falhou:",e); }
  const hojeISO=a.gerado_em||new Date().toISOString().slice(0,10);
  // semana a semana (ultimas 12) - medianas nas metricas de saude
  try{
    const hojeWk=wkKeyG(hojeISO);
    const sem=_bucketsJS("sem").filter(b=>b.k!==hojeWk).slice(-12);
    L.push("SEMANA A SEMANA (apenas semanas COMPLETAS; a semana em curso foi omitida; recuperacao em MEDIANA):");
    sem.forEach(b=>L.push(`  ${b.k}: carga ${Math.round(b.carga)}, pedal ${b.cic_h.toFixed(1)}h(${b.cic_n}${b.ind_n?`, ${b.ind_n} indoor`:""}), forca ${b.for_n}x, boxe ${b.box_n}x, km ${Math.round(b.km)}, sono ${medN(b.sono)??"-"}h, FCrep ${medN(b.fcrep)??"-"}, HRV ${medN(b.hrv)??"-"}, VO2 ${b.vo2??"-"}`));
  }catch(e){ console.error("digest semana-a-semana falhou:",e); }
  // mes a mes (ultimos 7; o mes em curso e marcado como parcial)
  try{
    const mesAtual=hojeISO.slice(0,7);
    const ms=_bucketsJS("mes").slice(-7);
    L.push("MES A MES (recuperacao em MEDIANA; compare mes x mes anterior e mesmo mes de antes):");
    ms.forEach(b=>L.push(`  ${b.k}${b.k===mesAtual?" (parcial)":""}: carga ${Math.round(b.carga)}, pedal ${b.cic_h.toFixed(1)}h(${b.cic_n}${b.ind_n?`, ${b.ind_n} indoor`:""}), forca ${b.for_n}x, boxe ${b.box_n}x, km ${Math.round(b.km)}, sono ${medN(b.sono)??"-"}h, FCrep ${medN(b.fcrep)??"-"}, HRV ${medN(b.hrv)??"-"}, VO2 ${b.vo2??"-"}`));
  }catch(e){ console.error("digest mes-a-mes falhou:",e); }
  // trimestre a trimestre (o trimestre em curso e marcado como parcial)
  try{
    const kfT=keyFnG("tri"); const triAtual=kfT(hojeISO);
    const ts=_bucketsJS("tri").slice(-6);
    L.push("TRIMESTRE A TRIMESTRE (recuperacao em MEDIANA; visao de longo prazo):");
    ts.forEach(b=>L.push(`  ${b.k}${b.k===triAtual?" (parcial)":""}: carga ${Math.round(b.carga)}, pedal ${b.cic_h.toFixed(1)}h(${b.cic_n}${b.ind_n?`, ${b.ind_n} indoor`:""}), forca ${b.for_n}x, boxe ${b.box_n}x, km ${Math.round(b.km)}, sono ${medN(b.sono)??"-"}h, FCrep ${medN(b.fcrep)??"-"}, HRV ${medN(b.hrv)??"-"}, VO2 ${b.vo2??"-"}`));
  }catch(e){ console.error("digest tri-a-tri falhou:",e); }
  // atividades recentes detalhadas (ultimas 15)
  const ats=(a.ativs||[]).slice().sort((x,y)=>(x.d<y.d?-1:(x.d>y.d?1:0))).slice(-20);
  if(ats.length){
    L.push("ATIVIDADES RECENTES (mais novas por ultimo):");
    ats.forEach(x=>{
      const partes=[`${x.d} "${x.nome||x.tipo||x.cat}" [${MODAL_ROT[modal(x)]}]`, `${(x.h*60).toFixed(0)}min`];
      if(x.km) partes.push(`${x.km}km`);
      if(x.hr) partes.push(`FCmed ${x.hr}${x.hrmax?("/max "+x.hrmax):""}`);
      if(x.pot) partes.push(`pot ${x.pot}W${x.np?("/NP "+x.np):""}`);
      if(x.cad) partes.push(`cad ${x.cad}`);
      if(x.te) partes.push(`TE ${x.te}`);
      if(x.carga) partes.push(`carga ${x.carga}`);
      if(x.cal) partes.push(`${x.cal}kcal`);
      L.push("  "+partes.join(", "));
    });
  }
  (a.plano||[]).slice(0,8).forEach(it=>L.push(`SINAL [${it.nivel}] ${it.titulo}: ${it.texto}`));
  return L.join("\n");
}

// system em blocos com cache: instrucoes e dados se repetem entre a avaliacao e as perguntas -> ~90% mais barato na releitura
async function callClaude(blocos, messages, maxTokens){
  const key = localStorage.getItem(KEYLS);
  if(!key) throw new Error("Configure sua chave da IA em Ajustes.");
  const system=(Array.isArray(blocos)?blocos:[{text:String(blocos)}]).map(b=>Object.assign({type:"text",text:b.text},b.cache?{cache_control:{type:"ephemeral"}}:{}));
  const res = await fetch("https://api.anthropic.com/v1/messages",{
    method:"POST",
    headers:{"x-api-key":key,"anthropic-version":"2023-06-01","content-type":"application/json","anthropic-dangerous-direct-browser-access":"true"},
    body:JSON.stringify({model:CFG.MODEL||"claude-sonnet-4-6",max_tokens:maxTokens||1200,system,messages})
  });
  if(!res.ok) throw new Error("IA: "+res.status+" "+(await res.text()).slice(0,200));
  const j=await res.json();
  return (j.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("\n").trim();
}

async function getHistorico(n){ const {data}=await sb.from("coach_history").select("criado_em,texto").eq("user_id",UID).order("criado_em",{ascending:false}).limit(n||3); return (data||[]).reverse(); }
function contexto(hist){
  const h=(hist||[]).map(x=>`--- ${(x.criado_em||"").slice(0,10)} ---\n${(x.texto||"").slice(0,2500)}`).join("\n")||"Sem aconselhamentos anteriores.";
  return [{text:SYSTEM,cache:true},{text:`=== DADOS ATUAIS ===\n${digest(ANALISE)}\n\n=== ACONSELHAMENTOS ANTERIORES (os mais antigos podem trazer secoes de saude do formato antigo; a saude agora e do Huawei Coach) ===\n${h}`,cache:true}];
}

async function gerarAvaliacao(){
  const hist=await getHistorico(3);
  const ctx=contexto(hist);
  const texto=await callClaude(ctx,[{role:"user",content:"Facam a AVALIACAO DESTA SEMANA (apenas semana COMPLETA), parecer UNICO, seguindo A RISCA o formato: VEREDITO DO TREINO em 1 linha (VERDE/AMARELO/VERMELHO + porque) e as 4 secoes com no maximo ~350 palavras: 1) Como foi a semana (treinos AGRUPADOS + destaques pela data) 2) Prontidao e recuperacao (sono, FC de repouso e HRV so no que afetam o treino; ACWR; 1 associacao da secao RELACOES se explicar a semana; linha do Huawei Coach se AMARELO/VERMELHO) 3) Evolucao de desempenho (so o que mudou: perfil vs avaliacao anterior, mes x mes, trimestre x trimestre) 4) Plano da proxima semana (3-5 acoes em lista). Nada de avaliacao clinica. Cada numero uma unica vez. De continuidade aos conselhos anteriores sem repeti-los."}],1000);
  await sb.from("coach_history").insert({user_id:UID,resumo:Object.assign({},ANALISE?.resumo||{},{perfil:ANALISE?.perfil||{}}),texto});
  return texto;
}

/* ---------- periodos ---------- */
let GRANP="mes", OFFP=0;
function wkKeyG(d){const t=new Date(d+"T00:00:00");const o=(t.getDay()+6)%7;t.setDate(t.getDate()-o);return t.toISOString().slice(0,10);}
function keyFnG(g){
  if(g==="dia")return d=>d;
  if(g==="sem")return wkKeyG;
  if(g==="mes")return d=>d.slice(0,7);
  if(g==="tri")return d=>d.slice(0,4)+"-T"+(Math.floor((+d.slice(5,7)-1)/3)+1);
  if(g==="ano")return d=>d.slice(0,4);
  return d=>d.slice(0,7); // tudo = mes a mes
}
const MESN=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
function rotuloG(k,g){
  if(g==="dia"){const p=k.split("-");return p[2]+"/"+p[1];}
  if(g==="sem"){const p=k.split("-");return "sem "+p[2]+"/"+p[1];}
  if(g==="mes"){const p=k.split("-");return MESN[(+p[1])-1]+"/"+p[0].slice(2);}
  if(g==="tri"){const p=k.split("-T");return p[1]+"o tri/"+p[0].slice(2);}
  if(g==="ano")return k;
  const p=k.split("-");return MESN[(+p[1])-1]+"/"+p[0].slice(2); // tudo = mensal
}

/* ---------- render painel ---------- */
let charts=[];
function destroyCharts(){charts.forEach(c=>c.destroy());charts=[];}
function temAlgum(arr){return arr.some(v=>v!=null && !(typeof v==="number"&&isNaN(v)));}
function addChartCard(container,titulo,cfg){
  const lbl=document.createElement("div"); lbl.className="seclbl";
  const s=document.createElement("span"); s.textContent=titulo; lbl.appendChild(s);
  const card=document.createElement("div"); card.className="card";
  const box=document.createElement("div"); box.className="chartbox";
  const cv=document.createElement("canvas"); box.appendChild(cv); card.appendChild(box);
  container.append(lbl,card);
  cfg.options=cfg.options||{}; cfg.options.responsive=true; cfg.options.maintainAspectRatio=false;
  charts.push(new Chart(cv,cfg));
}
function calcProntidao(){
  const d=(ANALISE&&ANALISE.daily)||[], hoje=hojeLocal(), lim=addDias(hoje,-2);
  const ult=[...d].reverse().find(r=>r.sono!=null&&r.d>=lim);
  const fcU=[...d].reverse().find(r=>r.fcrep!=null&&r.d>=lim);
  if(!ult&&!fcU) return null;
  const base=d.filter(r=>r.d>=addDias(hoje,-31)&&r.d<hoje);
  let score=85; const det=[];
  if(ult){
    const s=ult.sono; score+= s<5?-25: s<6?-15: s<7?-6: 4;
    const med=medN(base.filter(r=>r.d!==ult.d).map(r=>r.sono).filter(v=>v!=null));
    if(med!=null&&s<med-1) score-=5;
    if(ult.sono_score!=null) score=Math.round((score+ult.sono_score)/2);
    det.push("sono "+fmtH(s)+"h"+(ult.sono_fonte==="huawei"?" [H]":""));
  }
  if(fcU){
    // linha de base so do MESMO relogio (Garmin e Huawei medem FC de repouso diferente)
    const med=medN(base.filter(r=>r.d!==fcU.d&&r.fcrep_fonte===fcU.fcrep_fonte).map(r=>r.fcrep).filter(v=>v!=null));
    if(med!=null){ const dl=fcU.fcrep-med; score+= dl>=5?-20: dl>=3?-10: dl<=-2?3:0;
      det.push("FC rep "+fcU.fcrep+(dl>=3?" (+"+Math.round(dl)+")":"")+(fcU.fcrep_fonte==="huawei"?" [H]":"")); }
    else det.push("FC rep "+fcU.fcrep+(fcU.fcrep_fonte==="huawei"?" [H]":""));
  }
  if(ult&&ult.hrv!=null){ const mh=medN(base.map(r=>r.hrv).filter(v=>v!=null)); if(mh&&ult.hrv<mh*0.85){ score-=10; det.push("HRV "+ult.hrv+" abaixo do normal"); } }
  const acwr=ANALISE.resumo&&ANALISE.resumo.acwr_atual;
  if(acwr!=null){ if(acwr>1.4) score-=12; else if(acwr<0.8) score+=4; }
  const hw=vereditoHW();
  if(hw&&hw.cor==="VERMELHO") score=Math.min(score,55);
  score=Math.round(Math.max(0,Math.min(100,score)));
  return {score, acwr, hw, det, dia:(ult||fcU).d};
}
function atualizarProntidao(){
  const hero=$("heroProntidao"); if(!hero) return;
  const p=calcProntidao();
  if(!p){ hero.classList.add("hide"); return; }
  const {score,acwr,hw}=p;
  let nota,desc;
  if(score>=80){ nota="Pronto para intensidade"; desc="Boa recuperação — dia para um treino de qualidade."; }
  else if(score>=60){ nota="Treino moderado"; desc="Recuperação razoável; mantenha a intensidade controlada."; }
  else { nota="Priorize recuperação"; desc="Sinais de fadiga; prefira volume leve ou descanso."; }
  if(acwr!=null && acwr>1.4) desc="Carga aguda alta (ACWR "+Number(acwr).toFixed(2)+") — cuidado com a intensidade.";
  // se a vespera dessa noite tem contexto marcado, a nota baixa esta explicada (nao e fadiga de treino)
  const cxNoite=ctxTxt(addDias(p.dia,-1));
  if(cxNoite && score<80) desc="Noite afetada por: "+cxNoite+". Queda esperada, não sinal de fadiga do treino — hoje vá leve.";
  if(hw&&hw.cor==="VERMELHO") desc="Huawei Coach em VERMELHO ("+hw.rot+"): veja a avaliação de saúde antes de treinar forte.";
  else if(hw&&hw.cor==="AMARELO") desc+=" Saúde em AMARELO no Huawei Coach ("+hw.rot+").";
  $("ringVal").textContent=score;
  const fill=$("ringFill"); if(fill) fill.setAttribute("stroke-dasharray", score+" 100");
  $("readyLabel").textContent=nota;
  $("readyDesc").textContent=desc+" (base: "+p.det.join(" · ")+" de "+p.dia.slice(8,10)+"/"+p.dia.slice(5,7)+(p.det.some(x=>x.includes("[H]"))?"; [H] = Huawei D2":"")+")";
  hero.classList.remove("hide");
}
function renderPainel(){
  if(!ANALISE){ $("painelVazio").textContent="Ainda nao recebi seus dados. Rode o app no PC (rodar.bat) para enviar."; return; }
  $("painelVazio").textContent="";
  const r=ANALISE.resumo||{}, sd=ANALISE.saude||{};
  const cM={}; (ANALISE.ativs||[]).forEach(x=>{const m=modal(x); cM[m]=(cM[m]||0)+1;});
  const kp=[
    {l:"Atividades",v:r.n_atividades,u:"",sub:"último ano"+(r.horas_total!=null?" · "+Math.round(r.horas_total)+" h":"")},
    {l:"Pedais",v:(cM.ciclismo||0)+(cM.indoor||0),u:"",sub:(cM.indoor?cM.indoor+" indoor (spinning)":"ciclismo")},
    {l:"Força",v:cM.forca||0,u:"",sub:"musculação"},
    {l:"Boxe",v:cM.boxe||0,u:"",sub:"sessões"},
    {l:"ACWR",v:r.acwr_atual!=null?Number(r.acwr_atual).toFixed(2):"--",u:"",sub:"carga aguda/crônica"},
    {l:"Km pedal",v:r.km_ciclismo!=null?Math.round(r.km_ciclismo):"--",u:"",sub:"último ano"}];
  const kpiBox=$("kpis"); kpiBox.replaceChildren();
  for(const k of kp){
    const c=document.createElement("div"); c.className="kpi";
    const l=document.createElement("div"); l.className="kpi-l"; l.textContent=k.l;
    const row=document.createElement("div"); row.className="kpi-row";
    const v=document.createElement("span"); v.className="kpi-v"; v.textContent=(k.v??"--");
    const u=document.createElement("span"); u.className="kpi-u"; u.textContent=k.u||"";
    row.append(v,u);
    const sub=document.createElement("div"); sub.className="kpi-sub"; sub.textContent=k.sub||"";
    c.append(l,row,sub); kpiBox.appendChild(c);
  }
  atualizarProntidao();

  const Ball=_bucketsJS(GRANP);
  const LIM={dia:7,sem:5,mes:12,tri:8,ano:99,tudo:9999};
  const win=LIM[GRANP]||Ball.length, total=Ball.length;
  const maxOff=Math.max(0,Math.ceil(total/win)-1);
  if(OFFP>maxOff)OFFP=maxOff; if(OFFP<0)OFFP=0;
  const endIdx=total-OFFP*win, startIdx=Math.max(0,endIdx-win);
  const B=Ball.slice(startIdx,endIdx);
  // navegacao (zap)
  const navEl=document.getElementById("navP");
  if(navEl){ const some=win<total;
    navEl.style.display=some?"flex":"none";
    if(some){
      document.getElementById("lblP").textContent=B.length?(rotuloG(B[0].k,GRANP)+" - "+rotuloG(B[B.length-1].k,GRANP)):"";
      document.getElementById("prevP").disabled=(startIdx<=0);
      document.getElementById("nextP").disabled=(OFFP<=0);
    }
  }
  const linhas=[["Pedais",b=>b.cic_n],["Indoor",b=>b.ind_n],["Pedal h",b=>+b.cic_h.toFixed(1)],["Força",b=>b.for_n],["Boxe",b=>b.box_n],
    ["km",b=>Math.round(b.km)],["Carga",b=>Math.round(b.carga)],["VO2",b=>b.vo2],
    ["FC rep",b=>medN(b.fcrep)],["Sono h",b=>medN(b.sono)]];
  const cap={dia:"dia",sem:"semana",mes:"mes",tri:"trimestre",ano:"ano",tudo:"mes"}[GRANP];
  const capEl=document.getElementById("capPeriodo"); if(capEl) capEl.textContent="Cada coluna = 1 "+cap+" \u00b7 mostrando "+B.length+(Ball.length>B.length?(" de "+Ball.length):"");
  const lab=B.map(b=>rotuloG(b.k,GRANP));
  const tbl=document.createElement("table");
  const trh=document.createElement("tr"); trh.appendChild(document.createElement("th"));
  lab.forEach(x=>{const th=document.createElement("th");th.textContent=x;trh.appendChild(th);});
  tbl.appendChild(trh);
  linhas.forEach(([t,g])=>{
    const tr=document.createElement("tr");
    const td0=document.createElement("td"); td0.className="rowlab"; td0.textContent=t; tr.appendChild(td0);
    B.forEach(b=>{const td=document.createElement("td");const v=g(b);td.textContent=(v??"--");tr.appendChild(td);});
    tbl.appendChild(tr);
  });
  $("tabela").replaceChildren(tbl);
  destroyCharts();
  const ACC="#ff5e3a", AMBER="#e9c46a";
  const noX={grid:{display:false},border:{display:false},ticks:{display:false}};
  const softY={grid:{color:"rgba(255,255,255,.05)"},border:{display:false},ticks:{maxTicksLimit:4}};
  const legPt={legend:{display:true,labels:{boxWidth:8,boxHeight:8,usePointStyle:true,padding:14}}};
  charts.push(new Chart($("cCarga"),{type:"bar",data:{labels:lab,datasets:[{data:B.map(b=>Math.round(b.carga)),backgroundColor:ACC,borderRadius:6,borderSkipped:false,maxBarThickness:22}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{displayColors:false}},scales:{x:noX,y:{...softY,beginAtZero:true}}}}));
  charts.push(new Chart($("cSaude"),{type:"line",data:{labels:lab,datasets:[
    {label:"Sono (h)",data:B.map(b=>medN(b.sono)),borderColor:ACC,backgroundColor:"transparent",borderWidth:2.6,tension:.4,pointRadius:0,spanGaps:true}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:noX,y:softY}}}));
  const cfc=$("cFC");
  if(cfc){ const ctx=cfc.getContext("2d"); const grad=ctx.createLinearGradient(0,0,0,178); grad.addColorStop(0,"rgba(255,94,58,.34)"); grad.addColorStop(1,"rgba(255,94,58,0)");
    charts.push(new Chart(cfc,{type:"line",data:{labels:lab,datasets:[
      {label:"FC repouso",data:B.map(b=>medN(b.fcrep)),borderColor:ACC,backgroundColor:grad,borderWidth:2.6,fill:true,tension:.4,pointRadius:0,spanGaps:true},
      {label:"FC máx",data:B.map(b=>maxN(b.fcmax)),borderColor:AMBER,backgroundColor:"transparent",borderWidth:2,borderDash:[4,4],tension:.4,pointRadius:0,spanGaps:true}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:legPt,scales:{x:noX,y:softY}}}));
  }
  // ---- graficos extras (escondem-se quando nao ha dado no periodo) ----
  const GREEN="#34d399", PURPLE="#7c5cff", CYAN="#00b8d4", PINK="#ff2d55";
  const ln=(cor)=>({borderColor:cor,backgroundColor:"transparent",borderWidth:2.4,tension:.4,pointRadius:0,spanGaps:true});
  const mc=$("maisCharts");
  if(mc){ mc.replaceChildren();
    const rua=B.map(b=>+(b.cic_h-b.ind_h).toFixed(1)), indH=B.map(b=>+b.ind_h.toFixed(1)), forH=B.map(b=>+b.for_h.toFixed(1)), boxH=B.map(b=>+b.box_h.toFixed(1));
    const bar=(label,data,cor)=>({label,data,backgroundColor:cor,borderRadius:5,borderSkipped:false,maxBarThickness:22});
    const dsV=[bar("Ciclismo",rua,ACC),bar("Ciclismo indoor",indH,"#ff9f7a"),bar("Força",forH,AMBER),bar("Boxe",boxH,PURPLE)].filter(d=>d.data.some(v=>v>0));
    if(dsV.length) addChartCard(mc,"Volume de treino (h)",{type:"bar",data:{labels:lab,datasets:dsV},options:{plugins:legPt,scales:{x:{...noX,stacked:true},y:{...softY,stacked:true,beginAtZero:true}}}});
    const km=B.map(b=>Math.round(b.km));
    if(km.some(v=>v>0)) addChartCard(mc,"Distância pedalada (km)",{type:"bar",data:{labels:lab,datasets:[{data:km,backgroundColor:ACC,borderRadius:6,borderSkipped:false,maxBarThickness:22}]},options:{plugins:{legend:{display:false}},scales:{x:noX,y:{...softY,beginAtZero:true}}}});
    const vo2=B.map(b=>b.vo2);
    if(temAlgum(vo2)) addChartCard(mc,"VO2max",{type:"line",data:{labels:lab,datasets:[Object.assign({label:"VO2max",data:vo2},ln(CYAN))]},options:{plugins:{legend:{display:false}},scales:{x:noX,y:softY}}});
    const hrv=B.map(b=>avgN(b.hrv));
    if(temAlgum(hrv)) addChartCard(mc,"HRV noturna (ms)",{type:"line",data:{labels:lab,datasets:[Object.assign({label:"HRV",data:hrv},ln(PURPLE))]},options:{plugins:{legend:{display:false}},scales:{x:noX,y:softY}}});
  }
}

async function renderCoach(){
  const box=$("coachBox");
  const hist=await getHistorico(1);
  const ultima=hist[hist.length-1];
  const d=document.createElement("div");
  if(ultima){ d.className="coach"; d.textContent=ultima.texto; }
  else { d.className="coach dim"; d.textContent='Ainda nao ha avaliacao. Va em Ajustes e toque em "Gerar avaliacao da semana".'; }
  box.replaceChildren(d);
}

/* ---------- chat ---------- */
function addMsg(role,txt){const d=document.createElement("div");d.className="msg "+(role==="user"?"u":"a");d.textContent=txt;$("chat").appendChild(d);$("chat").scrollTop=$("chat").scrollHeight;return d;}
function addSep(diaISO){const p=diaISO.split("-");const d=document.createElement("div");d.className="sep";d.textContent=p[2]+"/"+p[1]+"/"+p[0];$("chat").appendChild(d);}
const SAUDACAO="Opa! Aqui e sua junta de treino: treinador e fisiologista do exercicio. Pergunte sobre sua semana, sua prontidao ou o que treinar. A saude fica no Huawei Coach. Lembramos do seu historico.";
async function carregarDatas(){
  const sel=$("histData"); if(!sel) return;
  const {data}=await sb.from("conversations").select("criado_em").eq("user_id",UID).order("criado_em",{ascending:false}).limit(500);
  const dias=[...new Set((data||[]).map(m=>(m.criado_em||"").slice(0,10)).filter(Boolean))];
  sel.replaceChildren();
  const o0=document.createElement("option"); o0.value=""; o0.textContent="Ultima interacao"; sel.appendChild(o0);
  dias.forEach(d=>{ const p=d.split("-"); const o=document.createElement("option"); o.value=d; o.textContent="Historico · "+p[2]+"/"+p[1]+"/"+p[0]; sel.appendChild(o); });
}
async function carregarConversa(dia){
  const chat=$("chat"); chat.replaceChildren();
  if(dia){  // historico de um dia especifico
    const {data}=await sb.from("conversations").select("role,content,criado_em").eq("user_id",UID)
      .gte("criado_em",dia+"T00:00:00").lte("criado_em",dia+"T23:59:59.999")
      .order("criado_em",{ascending:true}).limit(300);
    addSep(dia);
    (data||[]).forEach(m=>addMsg(m.role,m.content));
    if(!data||!data.length) addMsg("assistant","(sem mensagens nesta data)");
    return;
  }
  // padrao: apenas a ultima interacao (ultimas 2 mensagens)
  const {data}=await sb.from("conversations").select("role,content").eq("user_id",UID)
    .order("criado_em",{ascending:false}).limit(2);
  const ult=(data||[]).reverse();
  if(!ult.length){ addMsg("assistant",SAUDACAO); return; }
  ult.forEach(m=>addMsg(m.role,m.content));
}
async function enviarChat(texto){
  const hd=$("histData"); if(hd && hd.value){ hd.value=""; $("chat").replaceChildren(); }
  addMsg("user",texto); const pend=addMsg("assistant","...");
  try{
    let cq=sb.from("conversations").select("role,content").eq("user_id",UID).order("criado_em",{ascending:false}).limit(12);
    const _s=sinceVal(); if(_s) cq=cq.gte("criado_em",_s);
    const {data:conv0}=await cq; const conv=(conv0||[]).reverse();
    while(conv.length&&conv[0].role!=="user") conv.shift();
    const hist=await getHistorico(2);
    const msgs=[...conv.map(c=>({role:c.role,content:c.content})),{role:"user",content:texto}];
    const resp=await callClaude(contexto(hist),msgs,1000);
    pend.textContent=resp;
    await sb.from("conversations").insert([{user_id:UID,role:"user",content:texto},{user_id:UID,role:"assistant",content:resp}]);
    carregarDatas();
  }catch(e){ pend.textContent="Erro: "+e.message; }
}

/* ---------- navegacao/sessao ---------- */
function showTab(t){
  ["painel","avaliacao","treinador","config"].forEach(x=>{const el=$("t-"+x); if(el) el.classList.toggle("hide",x!==t);});
  document.querySelectorAll(".tabbar button").forEach(b=>b.classList.toggle("on",b.dataset.t===t));
}
async function carregarContexto(){
  try{
    const {data,error}=await sb.from("contexto_diario").select("dia,tags,nota").eq("user_id",UID).gte("dia",addDias(hojeLocal(),-200));
    if(error) throw error;
    CTX=new Map((data||[]).map(r=>[r.dia,{tags:r.tags||[],nota:r.nota||""}])); CTX_OK=true;
  }catch(e){ console.error("contexto do dia indisponivel:",e); CTX=new Map(); CTX_OK=false; }
}
async function salvarContexto(dia){
  const c=CTX.get(dia)||{tags:[],nota:""}, m=$("ctxMsg");
  try{
    let r;
    if(!c.tags.length && !c.nota){ r=await sb.from("contexto_diario").delete().eq("user_id",UID).eq("dia",dia); CTX.delete(dia); }
    else r=await sb.from("contexto_diario").upsert({user_id:UID,dia,tags:c.tags,nota:c.nota||null,atualizado_em:new Date().toISOString()});
    if(r.error) throw r.error;
    if(m) m.textContent="Salvo.";
    atualizarProntidao();
  }catch(e){ console.error("salvar contexto falhou:",e); if(m) m.textContent="Não consegui salvar: "+(e.message||e); }
}
function renderContexto(){
  if(!$("ctxCard")) return;
  if(!CTX_DIA) CTX_DIA=hojeLocal();
  $("ctxDia").textContent=rotDia(CTX_DIA);
  $("ctxNext").disabled=CTX_DIA>=hojeLocal();
  const c=CTX.get(CTX_DIA)||{tags:[],nota:""}, box=$("ctxChips");
  box.replaceChildren();
  CTX_TAGS.forEach(t=>{
    const on=c.tags.includes(t.k), b=document.createElement("button");
    b.type="button"; b.className="chip"+(on?" on":""); b.textContent=t.l; b.setAttribute("aria-pressed",on?"true":"false");
    b.onclick=()=>{
      const cur=CTX.get(CTX_DIA)||{tags:[],nota:""};
      const tags=cur.tags.includes(t.k)?cur.tags.filter(x=>x!==t.k):[...cur.tags,t.k];
      CTX.set(CTX_DIA,{tags,nota:cur.nota}); renderContexto(); salvarContexto(CTX_DIA);
    };
    box.appendChild(b);
  });
  $("ctxNota").value=c.nota||"";
  $("ctxMsg").textContent=CTX_OK?"":"Contexto indisponível: a tabela ainda não existe no banco.";
}
async function carregarTudo(){
  const {data:snap}=await sb.from("snapshots").select("dados,atualizado_em").eq("user_id",UID).maybeSingle();
  ANALISE=snap?.dados||null; SNAP_AT=snap?.atualizado_em||null;
  await Promise.all([carregarContexto(),carregarHuawei()]);
  mesclarHuawei();
  renderPainel(); renderContexto(); await renderCoach(); await carregarDatas(); await carregarConversa();
}
async function entrar(session){
  UID=session.user.id; $("uid").textContent=UID;
  $("login").classList.add("hide"); $("app").classList.remove("hide");
  $("apikey").value=localStorage.getItem(KEYLS)||"";
  await carregarTudo();
}
function deslogado(){ $("app").classList.add("hide"); $("login").classList.remove("hide"); }

/* ---------- eventos ---------- */
$("entrar").onclick=async()=>{
  const email=$("email").value.trim(), senha=$("senha").value;
  if(!email||!senha){$("loginMsg").textContent="Preencha e-mail e senha.";return;}
  $("loginMsg").textContent="Entrando...";
  const {error}=await sb.auth.signInWithPassword({email,password:senha});
  if(error)$("loginMsg").textContent="Erro: "+error.message+" (se for a 1a vez, toque em Criar senha)";
};
$("criar").onclick=async()=>{
  const email=$("email").value.trim(), senha=$("senha").value;
  if(!email||senha.length<6){$("loginMsg").textContent="Use uma senha de 6+ caracteres.";return;}
  $("loginMsg").textContent="Criando conta...";
  const {data,error}=await sb.auth.signUp({email,password:senha});
  if(error){$("loginMsg").textContent="Erro: "+error.message;return;}
  if(data && data.session){ return; } // ja logou
  // sem sessao -> tenta entrar (caso confirmacao de email esteja off)
  const r=await sb.auth.signInWithPassword({email,password:senha});
  $("loginMsg").textContent=r.error?("Conta criada. Agora toque em Entrar."):"";
};
$("sair").onclick=async()=>{await sb.auth.signOut();deslogado();};
document.querySelector(".tabbar").onclick=e=>{const t=e.target.dataset.t;if(t)showTab(t);};
$("enviar").onclick=()=>{const t=$("q").value.trim();if(!t)return;$("q").value="";enviarChat(t);};
$("q").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("enviar").click();}});
$("salvarKey").onclick=()=>{localStorage.setItem(KEYLS,$("apikey").value.trim());$("apikey").type="password";alert("Chave salva neste aparelho.");renderCoach();};
async function rodarAval(msgId){ const m=$(msgId); if(m)m.textContent="Gerando avaliacao... (pode levar ~1 min)"; try{ await gerarAvaliacao(); await renderCoach(); showTab("avaliacao"); if(m)m.textContent="Pronto!"; }catch(e){ if(m)m.textContent="Erro: "+e.message; } }
$("gerarAval").onclick=()=>rodarAval("avalMsg");
const ga2=$("gerarAval2"); if(ga2) ga2.onclick=()=>rodarAval("avalMsg2");

const nc=document.getElementById("novaConv"); if(nc) nc.addEventListener("click",()=>{localStorage.setItem(KEYSINCE,new Date().toISOString());const hd=$("histData");if(hd)hd.value="";$("chat").replaceChildren();addMsg("assistant","Nova conversa iniciada. Sobre o que vamos falar?");});
const hdEl=document.getElementById("histData"); if(hdEl) hdEl.addEventListener("change",()=>carregarConversa(hdEl.value||null));
document.getElementById("prevP").addEventListener("click",()=>{OFFP++;renderPainel();});
document.getElementById("nextP").addEventListener("click",()=>{OFFP--;renderPainel();});
const cxP=document.getElementById("ctxPrev"); if(cxP) cxP.addEventListener("click",()=>{CTX_DIA=addDias(CTX_DIA||hojeLocal(),-1);renderContexto();});
const cxN=document.getElementById("ctxNext"); if(cxN) cxN.addEventListener("click",()=>{const h=hojeLocal();CTX_DIA=addDias(CTX_DIA||h,1);if(CTX_DIA>h)CTX_DIA=h;renderContexto();});
const cxO=document.getElementById("ctxNota"); if(cxO) cxO.addEventListener("change",()=>{const d=CTX_DIA||hojeLocal();const cur=CTX.get(d)||{tags:[],nota:""};CTX.set(d,{tags:cur.tags,nota:cxO.value.trim().slice(0,200)});salvarContexto(d);});
document.getElementById("seg").addEventListener("click",e=>{const g=e.target.dataset.g;if(!g)return;GRANP=g;OFFP=0;[...document.querySelectorAll("#seg button")].forEach(x=>x.classList.toggle("on",x.dataset.g===g));renderPainel();});

(async()=>{
  UID=UID_FIXO;
  document.getElementById("login").classList.add("hide");
  document.getElementById("app").classList.remove("hide");
  const sair=document.getElementById("sair"); if(sair) sair.style.display="none";
  const ak=document.getElementById("apikey"); if(ak) ak.value=localStorage.getItem(KEYLS)||"";
  const uidEl=document.getElementById("uid"); if(uidEl) uidEl.textContent=UID;
  await carregarTudo();
  if("serviceWorker" in navigator){ try{ await navigator.serviceWorker.register("sw.js"); }catch(e){ console.error("registro do service worker falhou:",e); } }
})();
