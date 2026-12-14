"use strict";
const D = window.DADOS;
if (!D) {
  document.querySelector("main").textContent = "dados.js não encontrado: rode python analise.py nesta pasta.";
  throw new Error("dados.js ausente");
}
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const num = (v, c = 0) => v == null ? "—" : v.toLocaleString("pt-BR", {minimumFractionDigits: c, maximumFractionDigits: c});
const brl = v => v.toLocaleString("pt-BR", {style: "currency", currency: "BRL"});
const pct = (a, b, c = 2) => b ? num(100 * a / b, c) + "%" : "—";
const quando = m => { const d = new Date(m * 6e4).toISOString(); return d.slice(8, 10) + "/" + d.slice(5, 7) + " " + d.slice(11, 16); };
const hora = m => new Date(m * 6e4).toISOString().slice(11, 16);
const TIPOS = {pagamento: "Degradação do pagamento", catalogo: "Timeout de banco no catálogo", forca_bruta: "Força bruta no login", ataque_web: "Ataque web (SQLi / traversal)"};
const nomeTipo = t => TIPOS[t] || "Latência alta: " + t.slice(4);

function tabela(id, cab, linhas, numericas = []) {
  const cl = i => numericas.includes(i) ? ' class="n"' : "";
  $(id).innerHTML = "<table><thead><tr>" + cab.map((c, i) => `<th${cl(i)}>${c}</th>`).join("") + "</tr></thead><tbody>" +
    linhas.map(l => "<tr>" + l.map((c, i) => `<td${cl(i)}>${c}</td>`).join("") + "</tr>").join("") + "</tbody></table>";
}

/* ---------- cabeçalho e indicadores ---------- */
const K = D.kpi, S = D.series, M0 = D.meta.m0, N = S.n.length, T = D.transacoes;
const volume = K.eventos >= 1e6 ? num(K.eventos / 1e6, K.eventos % 1e6 ? 1 : 0) + (K.eventos >= 2e6 ? " milhões de" : " milhão de") : num(K.eventos / 1e3) + " mil";
$("base").textContent = `Base: log de ${volume} eventos (dados sintéticos)`;
$("meta").textContent = `${quando(M0)} a ${quando(M0 + N - 1)} UTC`;

const ticket = K.receita / (K.pedidos || 1);
$("kpis").innerHTML = [
  ["Eventos", num(K.eventos), `média ${num(K.media_min)}/min · pico ${num(K.pico_n)} em ${quando(K.pico_min)}`],
  ["Erros 5xx", pct(K.e5, K.eventos), `${num(K.e5)} eventos`],
  ["Respostas 4xx", pct(K.e4, K.eventos), `${num(K.e4)} eventos, inclui ataques bloqueados`],
  ["Receita", brl(K.receita), `${num(K.pedidos)} pedidos · ticket médio ${brl(ticket)}`],
  ["Checkouts perdidos", num(K.perdidos), `estimativa: ${brl(K.perdidos * ticket)} (× ticket médio)`],
].map(([a, b, c]) => `<div class="card kpi"><span class="sub">${a}</span><b>${b}</b><span class="sub">${c}</span></div>`).join("");

/* ---------- conclusões ---------- */
(function () {
  const de = t => D.incidentes.filter(i => i.tipo === t);
  const dur = l => l.reduce((a, i) => a + i.fim - i.ini, 0);
  const itens = [];
  const p = de("pagamento"), f = T.funil;
  if (p.length) itens.push(["Pagamento degradado", `${p.length} janelas (${num(dur(p))} min no total). p95 chega a ${num(Math.max(...p.map(i => i.p95)))} ms contra ${num(p[0].base)} ms típicos. Conversão do checkout cai de ${pct(f.normal.purchase_completed || 0, f.normal.iniciados, 1)} para ${pct(f.degradado.purchase_completed || 0, f.degradado.iniciados, 1)}. A lentidão atinge todas as instâncias e rotas (ver tabelas de pagamento), o que sugere causa no provedor ou dependência comum, não em um host.`]);
  const c = de("catalogo");
  if (c.length) itens.push(["Catálogo com timeout de banco", `${c.length} janelas (${num(dur(c))} min). p95 chega a ${num(Math.max(...c.map(i => i.p95)))} ms contra ${num(c[0].base)} ms típicos, com erros 503 <code>database_connection_timeout</code>.`]);
  const b = de("forca_bruta"), ips = D.atacantes.filter(a => a.eventos.authentication_failed);
  if (b.length) itens.push(["Força bruta / credential stuffing", `${b.length} rajadas em <code>/auth/login</code>, de ${ips.map(a => `${esc(a.ip)} (${esc(a.pais)})`).join(" e ")}. ${ips.some(a => a.logins_ok) ? "<strong>Houve login bem-sucedido a partir desses IPs: investigar contas.</strong>" : "Nenhum login bem-sucedido a partir desses IPs nos logs."}`]);
  const w = de("ataque_web"), ipw = D.atacantes.filter(a => a.eventos.request_blocked);
  if (w.length) itens.push(["Ataques web", `${w.length} rajadas de ${ipw.map(a => `${esc(a.ip)} (<code>${esc(a.agente)}</code>)`).join(" e ")}: SQL injection e path traversal, respondidos com 403 pelo WAF.`]);
  for (const t of new Set(D.incidentes.map(i => i.tipo).filter(t => t.startsWith("lat:"))))
    itens.push([nomeTipo(t), `${de(t).length} janelas.`]);
  const horas = {};
  S.n.forEach((v, i) => (horas[Math.floor((M0 + i) % 1440 / 60)] ||= []).push(v));
  const med = Object.entries(horas).map(([h, a]) => [+h, a.sort((x, y) => x - y)[a.length >> 1]]);
  const piso = Math.min(...med.map(x => x[1])), altas = med.filter(x => x[1] > 1.2 * piso);
  if (altas.length) {
    const hs = altas.map(x => x[0]).sort((a, b) => a - b), pico = altas.reduce((a, x) => a + x[1], 0) / altas.length;
    itens.unshift(["Pico diário de tráfego", `Das ${hs[0]}h às ${hs[hs.length - 1] + 1}h UTC o volume típico é de cerca de ${num(pico)} eventos/min, ${num(100 * (pico / piso - 1))}% acima do restante do dia (${num(piso)}/min).`]);
  }
  $("conclusoes").innerHTML = itens.map(([a, b]) => `<p><strong>${a}.</strong> ${b}</p>`).join("") +
    `<p class="sub">Critério: minuto com p95 acima de 3× o p95 típico (mediana dos minutos) ou com 10+ requisições maliciosas; minutos separados por até 1 min formam o mesmo incidente. Qualidade dos dados: ${num(D.meta.invalidas)} linhas inválidas, ${num(D.meta.compras_repetidas)} compras repetidas, ${num(T.falhas_sem_estorno)} falhas de pagamento sem liberação de estoque.</p>`;
})();

/* ---------- gráficos temporais ---------- */
let ini = 0, fim = N, destaque = null;
const dica = $("dica");

function agrupar(serie, passo, modo) {
  const out = [];
  for (let i = ini; i < fim; i += passo) {
    let soma = 0, max = null;
    for (let j = i; j < Math.min(i + passo, fim); j++) {
      const v = serie[j];
      if (v == null) continue;
      soma += v;
      if (max == null || v > max) max = v;
    }
    out.push(modo === "max" ? max : soma);
  }
  return out;
}

function teto(v) {
  if (!v) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 8, 10].map(f => f * p).find(x => x >= v);
}

/* series: [{nome, cor, v}], faixas: tipos de incidente a sombrear */
function grafico(el, series, passo, faixas, fmt, altura = 170) {
  const caixa = typeof el === "string" ? $(el) : el;
  const W = Math.max(260, caixa.clientWidth), H = altura, L = 56, R = 8, Tp = 8, B = 20;
  const n = series[0].v.length;
  const max = teto(Math.max(0, ...series.flatMap(s => s.v.filter(v => v != null))));
  const x = i => L + (n < 2 ? 0 : i * (W - L - R) / (n - 1));
  const y = v => Tp + (H - Tp - B) * (1 - v / max);
  const xm = m => L + (m - M0 - ini) / Math.max(1, fim - ini) * (W - L - R);
  let s = "";
  const sombra = D.incidentes.filter(i => faixas.includes(i.tipo) && i.fim > M0 + ini && i.ini < M0 + fim);
  for (const i of sombra) {
    const a = Math.max(L, xm(i.ini)), b = Math.min(W - R, xm(i.fim));
    s += `<rect x="${a}" y="${Tp}" width="${Math.max(1, b - a)}" height="${H - Tp - B}" fill="var(--band)"/>`;
  }
  for (const f of [0, .5, 1])
    s += `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(${f ? "--grid" : "--axis"})"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${fmt(max * f)}</text>`;
  const longo = fim - ini > 1440;
  const marcas = W < 420 ? 3 : 5;
  for (let k = 0; k < marcas; k++) {
    const m = M0 + ini + Math.round(k * (fim - ini - 1) / (marcas - 1));
    s += `<text x="${xm(m)}" y="${H - 4}" text-anchor="${k === 0 ? "start" : k === marcas - 1 ? "end" : "middle"}">${longo ? quando(m).slice(0, 5) + " " + hora(m).slice(0, 2) + "h" : hora(m)}</text>`;
  }
  for (const sr of series) {
    let d = "", solto = true;
    sr.v.forEach((v, i) => {
      if (v == null) { solto = true; return; }
      d += (solto ? "M" : "L") + x(i).toFixed(1) + " " + y(v).toFixed(1);
      solto = false;
    });
    s += `<path d="${d}" fill="none" stroke="var(${sr.cor})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  const leg = [];
  if (series.length > 1) leg.push(...series.map(sr => `<span><i style="background:var(${sr.cor})"></i>${sr.nome}</span>`));
  if (faixas.length) leg.push(`<span><i class="faixa"></i>Incidente: ${faixas.map(nomeTipo).join(", ").toLowerCase()}</span>`);
  caixa.innerHTML = `<div class="legenda">${leg.join("")}</div><svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${series.map(sr => sr.nome).join(", ")}">${s}<line class="cursor" y1="${Tp}" y2="${H - B}" stroke="var(--ink2)" visibility="hidden"/></svg>`;
  const svg = caixa.querySelector("svg"), cursor = svg.querySelector(".cursor");
  svg.onpointermove = e => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) * W / r.width - L) / (W - L - R) * (n - 1))));
    cursor.setAttribute("x1", x(i)); cursor.setAttribute("x2", x(i)); cursor.setAttribute("visibility", "visible");
    const m = M0 + ini + i * passo;
    dica.innerHTML = `<b>${quando(m)}${passo > 1 ? " – " + hora(Math.min(m + passo, M0 + fim)) : ""}</b><br>` +
      series.map(sr => `${sr.nome}: ${sr.v[i] == null ? "sem dados" : fmt(sr.v[i])}`).join("<br>");
    dica.style.display = "block";
    dica.style.left = Math.min(e.clientX + 12, innerWidth - dica.offsetWidth - 8) + "px";
    dica.style.top = (e.clientY + 12) + "px";
  };
  svg.onpointerleave = () => { dica.style.display = "none"; cursor.setAttribute("visibility", "hidden"); };
}

function listarPeriodos() {
  const linhas = [];
  let maior = null;
  for (let h = Math.floor((M0 + ini) / 60); h * 60 < M0 + fim; h++) {
    const a = Math.max(ini, h * 60 - M0), b = Math.min(fim, (h + 1) * 60 - M0);
    const t = s => s.slice(a, b).reduce((x, y) => x + y, 0);
    const n = t(S.n), e5 = t(S.e5);
    if (!maior || n > maior[1]) maior = [h * 60, n];
    linhas.push([`<span class="tag">${quando(h * 60)}</span>`, num(n), ...D.servicos.map(s => num(t(S.serv[s]))), num(t(S.e4)), num(e5), pct(e5, n), brl(t(S.receita))]);
  }
  tabela("tabPeriodo", ["Hora (UTC)", "Total", ...D.servicos.map(esc), "4xx", "5xx", "Taxa 5xx", "Receita"], linhas,
    Array.from({length: D.servicos.length + 5}, (_, i) => i + 1));
  $("picos").textContent = `Segue o período escolhido acima. Hora de maior tráfego: ${quando(maior[0])}, com ${num(maior[1])} eventos. Horas nas pontas do período podem estar incompletas.`;
}

function desenhar() {
  listarPeriodos();
  const passo = Math.max(1, Math.ceil((fim - ini) / 360));
  $("gran").textContent = `intervalo de ${passo} min por ponto`;
  const soma = s => agrupar(s, passo, "soma");
  const tot = soma(S.n), e5 = soma(S.e5);
  const inteiro = v => num(v);
  grafico("gTrafego", [{nome: "Eventos", cor: "--s1", v: tot}], passo, ["pagamento"], inteiro);
  grafico("gErro", [{nome: "Erros 5xx", cor: "--s1", v: e5.map((v, i) => tot[i] ? 100 * v / tot[i] : null)}], passo, ["pagamento", "catalogo"], v => num(v, 1) + "%");
  grafico("gSeg", [{nome: "Força bruta (login)", cor: "--s1", v: soma(S.bruta)}, {nome: "Ataque web", cor: "--s2", v: soma(S.web)}], passo, [], inteiro);
  grafico("gReceita", [{nome: "Receita", cor: "--s1", v: soma(S.receita)}], passo, ["pagamento"], v => "R$ " + (v >= 1000 ? num(v / 1000, v >= 10000 ? 0 : 1) + " mil" : num(v)));
  grafico("gPerdidos", [{nome: "Checkouts perdidos", cor: "--s1", v: soma(S.perdidos)}], passo, ["pagamento"], v => num(v, v % 1 ? 1 : 0));
  const faixaDe = {"payment-gateway": ["pagamento"], "checkout-service": ["pagamento"], "catalog-api": ["catalogo"]};
  if (!$("gLat").children.length)
    $("gLat").innerHTML = D.latencia.map(l => `<div class="card"><h3>${esc(l.servico)}</h3><div data-s="${esc(l.servico)}"></div></div>`).join("");
  for (const el of $("gLat").querySelectorAll("[data-s]")) {
    const s = el.dataset.s;
    grafico(el, [{nome: "p95", cor: "--s1", v: agrupar(S.p95[s], passo, "max")}], passo, faixaDe[s] || [], v => num(v) + " ms", 130);
  }
}

/* ---------- filtro de período ---------- */
(function () {
  const op = [["0," + N, "Período completo"]];
  const d0 = Math.floor(M0 / 1440), d1 = Math.floor((M0 + N - 1) / 1440);
  if (d1 > d0) for (let d = d0; d <= d1; d++)
    op.push([Math.max(0, d * 1440 - M0) + "," + Math.min(N, (d + 1) * 1440 - M0), "Dia " + quando(d * 1440).slice(0, 5)]);
  else for (let h = Math.floor(M0 / 60); h * 60 < M0 + N; h++)
    op.push([Math.max(0, h * 60 - M0) + "," + Math.min(N, (h + 1) * 60 - M0), hora(h * 60) + " – " + hora((h + 1) * 60)]);
  $("fper").innerHTML = op.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  $("fper").onchange = e => { [ini, fim] = e.target.value.split(",").map(Number); $("fper").querySelector("[data-zoom]")?.remove(); desenhar(); };
})();

function aproximar(inc) {
  const folga = 10;
  ini = Math.max(0, inc.ini - M0 - folga); fim = Math.min(N, inc.fim - M0 + folga);
  $("fper").querySelector("[data-zoom]")?.remove();
  const o = new Option(`Incidente ${quando(inc.ini)} (±${folga} min)`, `${ini},${fim}`, true, true);
  o.dataset.zoom = 1;
  $("fper").add(o);
  desenhar();
  $("trafego").scrollIntoView({behavior: "smooth"});
}

/* ---------- registro de incidentes ---------- */
function listarIncidentes() {
  const t = $("ftipo").value;
  const l = D.incidentes.filter(i => !t || i.tipo === t);
  $("nInc").textContent = `${num(l.length)} incidentes`;
  tabela("tabInc", ["Início", "Fim", "Duração", "Incidente", "Serviços", "Evidência"],
    l.map(i => [`<span class="tag">${quando(i.ini)}</span>`, `<span class="tag">${quando(i.fim)}</span>`, (i.fim - i.ini) + " min", nomeTipo(i.tipo), esc(i.servicos), esc(i.ev)]), [2]);
  $("tabInc").querySelectorAll("tbody tr").forEach((tr, k) => {
    tr.className = "clic"; tr.tabIndex = 0;
    tr.onclick = () => aproximar(l[k]);
    tr.onkeydown = e => { if (e.key === "Enter") aproximar(l[k]); };
  });
}
$("ftipo").innerHTML = '<option value="">Todos</option>' + [...new Set(D.incidentes.map(i => i.tipo))].map(t => `<option value="${esc(t)}">${esc(nomeTipo(t))}</option>`).join("");
$("ftipo").onchange = listarIncidentes;
listarIncidentes();

/* ---------- barras e tabelas ---------- */
function barras(id, linhas) {
  const max = Math.max(1, ...linhas.map(l => l[1]));
  $(id).innerHTML = linhas.map(([r, v, t]) => `<div class="barra"><span>${esc(r)}</span><div><div style="width:${100 * v / max}%"></div></div><span>${t}</span></div>`).join("");
}
const totalServ = s => Object.values(D.servico_status[s]).reduce((a, b) => a + b, 0);
const erroServ = s => Object.entries(D.servico_status[s]).reduce((a, [st, n]) => a + (st >= 500 ? n : 0), 0);
barras("bServ", D.servicos.map(s => [s, erroServ(s), `${num(erroServ(s))} · ${pct(erroServ(s), totalServ(s), 1)}`]).sort((a, b) => b[1] - a[1]));
const porStatus = D.status.map(st => [st, D.servicos.reduce((a, s) => a + D.servico_status[s][st], 0)]);
barras("bStatus", porStatus.map(([st, n]) => [st, n, num(n)]));
tabela("tabMatriz", ["Serviço", ...D.status, "Total"],
  D.servicos.map(s => [esc(s), ...D.status.map(st => num(D.servico_status[s][st])), num(totalServ(s))]),
  D.status.map((_, i) => i + 1).concat(D.status.length + 1));

const tres = v => v ? v.map(x => num(x)).join(" / ") : "—";
tabela("tabLat", ["Serviço", "Geral", "Normal", "Incidente"],
  D.latencia.map(l => [esc(l.servico), tres(l.geral), tres(l.normal), tres(l.incidente)]), [1, 2, 3]);
for (const [id, k, rot] of [["tabHost", "host", "Instância"], ["tabRota", "rota", "Rota"]])
  tabela(id, [rot, "Eventos normais", "p95 normal", "Eventos em incidente", "p95 em incidente"],
    D.cortes[k].map(c => [esc(c.valor), num(c.n_fora), num(c.p95_fora), num(c.n_dentro), num(c.p95_dentro)]), [1, 2, 3, 4]);

tabela("tabIp", ["IP", "País", "Eventos", "Tipo", "Rota principal", "User agent", "Primeiro", "Último", "Logins com sucesso"],
  D.atacantes.map(a => [esc(a.ip), esc(a.pais), num(a.n),
    Object.entries(a.eventos).map(([e, n]) => `<span class="tag">${esc(e)}: ${num(n)}</span>`).join("<br>"),
    `<code>${esc(a.rota)}</code>`, `<code>${esc(a.agente)}</code>`, quando(a.de), quando(a.ate), num(a.logins_ok)]), [2, 8]);

tabela("tabAuth", ["Origem", "IPs", "Falhas (401)", "Limitadas (429)", "Logins com sucesso", "Máx. falhas por IP"],
  [["IPs atacantes", D.autenticacao.atacantes], ["Demais usuários", D.autenticacao.demais]].map(([nome, o]) =>
    [nome, ...["ips", "falhas", "limitadas", "sucessos", "max_falhas_ip"].map(k => num(o[k] || 0))]), [1, 2, 3, 4, 5]);
tabela("tabRotas", ["Rota", "Eventos", "4xx", "5xx", "% erro (4xx + 5xx)"],
  D.rotas.map(r => [`<code>${esc(r.rota)}</code>`, num(r.n), num(r.e4), num(r.e5), pct(r.e4 + r.e5, r.n, 1)]), [1, 2, 3, 4]);

tabela("tabFunil", ["Etapa", "Normal", "%", "Degradado", "%"],
  [["iniciados", "Checkouts iniciados"], ["stock_reserved", "Estoque reservado"], ["insufficient_stock", "Sem estoque"],
   ["payment_authorized", "Pagamento autorizado"], ["payment_gateway_timeout", "Timeout do gateway"],
   ["circuit_breaker_open", "Circuit breaker aberto"], ["checkout_payment_failed", "Checkout falhou no pagamento"],
   ["stock_released", "Estoque liberado"], ["purchase_completed", "Compra concluída"]]
  .map(([k, nome]) => {
    const a = T.funil.normal[k] || 0, b = T.funil.degradado[k] || 0;
    return [nome, num(a), pct(a, T.funil.normal.iniciados, 1), num(b), pct(b, T.funil.degradado.iniciados, 1)];
  }), [1, 2, 3, 4]);

if (T.exemplo) {
  $("exTrace").innerHTML = `trace_id <code>${esc(T.exemplo.trace_id)}</code> · pedido <code>${esc(T.exemplo.pedido)}</code>`;
  tabela("tabEx", ["Hora (UTC)", "Serviço", "Evento", "Status", "ms"],
    T.exemplo.etapas.map(e => [esc(e.ts.slice(11, 23).replace("Z", "")), esc(e.host), esc(e.evento), e.status, num(e.ms)]), [3, 4]);
} else $("exTrace").textContent = "Nenhuma transação com falha em janela de degradação.";

desenhar();
let espera, largura = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === largura) return;
  largura = innerWidth; clearTimeout(espera); espera = setTimeout(desenhar, 150);
});
