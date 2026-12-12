// Gera tudo o que é preciso para publicar o ERAS: node tools/build-release.cjs
// Saída em dist\publicar:
//   ERAS-Windows.zip  -> ERAS.exe (programa portátil, um arquivo) + LEIA-ME.txt + CREDITOS.txt
//   ERAS-web.zip      -> versão para navegador (itch.io / qualquer site estático), index.html na raiz
//   web\              -> a mesma versão web descompactada, para testar
// Fotos de líderes que não vêm do Wikimedia Commons (licença incerta) ficam de fora da versão pública.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const G = path.resolve(__dirname, '..'), OUT = path.join(G, 'dist', 'publicar'), WEB = path.join(OUT, 'web');
const A = path.join(__dirname, 'app'), W = path.join(A, 'www');
const pkg = JSON.parse(fs.readFileSync(path.join(A, 'neutralino.config.json'), 'utf8'));
const VERSAO = pkg.version;

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(WEB, { recursive: true });

// 1) arquivos do jogo
for (const f of ['index.html', 'engine.js', 'ui.js', 'roster.js']) fs.copyFileSync(path.join(G, f), path.join(WEB, f));
for (const d of ['data', 'assets']) fs.cpSync(path.join(G, d), path.join(WEB, d), { recursive: true });

// 2) fotos com licença incerta: remove o arquivo e a referência (a interface mostra a inicial do líder)
const cred = fs.readFileSync(path.join(G, 'assets', 'leaders', 'CREDITOS.txt'), 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('\t'));
const fora = cred.filter(([f, u]) => f && u && /^https?:/.test(u) && !/wikimedia\.org|wikipedia\.org/.test(u)).map(([f]) => f);
const credOk = cred.filter(([f]) => !fora.includes(f)).map(x => x.join('\t')).join('\n') + '\n';
fs.writeFileSync(path.join(WEB, 'assets', 'leaders', 'CREDITOS.txt'), credOk);
for (const f of fora) fs.rmSync(path.join(WEB, 'assets', 'leaders', f), { force: true });
let refs = 0;
for (const f of fs.readdirSync(path.join(WEB, 'data')).concat(['../roster.js'])) {
  const p = path.join(WEB, 'data', f); if (!fs.existsSync(p) || !p.endsWith('.js')) continue;
  let s = fs.readFileSync(p, 'utf8'); const s0 = s;
  for (const x of fora) { const re = new RegExp(',\\s*"?img"?\\s*:\\s*"assets/leaders/' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"', 'g'); s = s.replace(re, () => (refs++, '')); }
  if (s !== s0) fs.writeFileSync(p, s);
}
console.log('fotos fora da versão pública:', fora.length, '| referências removidas:', refs);

// 3) textos
const leia = `ERAS: Simulador do Mundo  (versão ${VERSAO})
=========================================

Um simulador de história mundial: escolha um cenário (Mundo Atual, Primeira e
Segunda Guerra, Guerras Napoleônicas, Império Romano, Era das Navegações,
Estados do Brasil e outros) e assista às nações guerrearem, fazerem a paz,
crescerem e caírem, ou comande uma delas no modo Jogar.

COMO ABRIR (Windows 10/11)
  Dê dois cliques em ERAS.exe. Não precisa instalar.
  Se o Windows mostrar "O Windows protegeu o computador", clique em
  "Mais informações" e depois em "Executar assim mesmo" (o programa não tem
  assinatura digital paga).
  O jogo usa o WebView2, que já vem no Windows 10 e 11.

SAVES
  O jogo salva sozinho a cada 100 meses e ao voltar ao menu pela casinha.
  Os saves ficam guardados neste computador.

CONTROLES
  Arrastar: mover o mapa      Roda do mouse: zoom
  Clique: selecionar          Botão direito: mover tropas (modo Jogar)
  Espaço: simular / pausar

CRÉDITOS
  Mapas: Natural Earth (domínio público) e IBGE.
  Bandeiras: flag-icons (MIT) e Wikimedia Commons.
  Fotos de líderes: Wikimedia Commons (ver assets/leaders/CREDITOS.txt).
  Fontes: Saira e Luckiest Guy (SIL Open Font License).
`;
fs.writeFileSync(path.join(OUT, 'LEIA-ME.txt'), leia.replace(/\n/g, '\r\n'));
fs.writeFileSync(path.join(OUT, 'CREDITOS.txt'), credOk.replace(/\n/g, '\r\n'));

const zip = (src, dst) => execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${src}' -DestinationPath '${dst}' -Force"`, { stdio: 'inherit' });

// 4) versão web
zip(path.join(WEB, '*'), path.join(OUT, 'ERAS-web.zip'));

// 5) programa para Windows (Neutralino, porta fixa para os saves não se perderem entre aberturas)
fs.rmSync(W, { recursive: true, force: true }); fs.cpSync(WEB, W, { recursive: true });
const run = c => execSync(c, { cwd: A, stdio: 'inherit' });
if (!fs.existsSync(path.join(A, 'bin', 'neutralino-win_x64.exe'))) run('npx --yes @neutralinojs/neu@11.8.0 update');
run('npx --yes @neutralinojs/neu@11.8.0 build --embed-resources');
const exe = path.join(OUT, 'ERAS.exe'); fs.copyFileSync(path.join(A, 'dist', 'ERAS', 'ERAS-win_x64.exe'), exe);
try { // ícone e nome do programa no próprio .exe (opcional: precisa do pacote resedit em tools/app)
  const ResEdit = require(path.join(A, 'node_modules', 'resedit', 'dist', 'index.js')), PE = require(path.join(A, 'node_modules', 'pe-library', 'dist', 'index.js'));
  const bin = fs.readFileSync(exe), ex = PE.NtExecutable.from(bin, { ignoreCert: true }), res = PE.NtExecutableResource.from(ex);
  const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(G, 'assets', 'logo', 'eras.ico')));
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map(i => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] || ResEdit.Resource.VersionInfo.createEmpty();
  const [a, b, c] = VERSAO.split('.').map(Number); vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, { FileDescription: 'ERAS: Simulador do Mundo', ProductName: 'ERAS: Simulador do Mundo', OriginalFilename: 'ERAS.exe', InternalName: 'ERAS', CompanyName: 'ERAS', LegalCopyright: 'ERAS' });
  vi.outputToResourceEntries(res.entries); res.outputResource(ex); fs.writeFileSync(exe, Buffer.from(ex.generate()));
  console.log('ícone aplicado ao ERAS.exe');
} catch (e) { console.log('ícone do .exe não aplicado (' + e.message.split('\n')[0] + ')'); }
fs.copyFileSync(exe, path.join(G, 'dist', 'ERAS.exe'));
const WIN = path.join(OUT, 'ERAS-Windows'); fs.mkdirSync(WIN);
for (const f of ['ERAS.exe', 'LEIA-ME.txt', 'CREDITOS.txt']) fs.copyFileSync(path.join(OUT, f), path.join(WIN, f));
zip(path.join(WIN, '*'), path.join(OUT, 'ERAS-Windows.zip'));
fs.rmSync(WIN, { recursive: true, force: true });
for (const f of ['ERAS-web.zip', 'ERAS-Windows.zip', 'ERAS.exe']) console.log(f.padEnd(18), (fs.statSync(path.join(OUT, f)).size / 1048576).toFixed(1) + ' MB');
