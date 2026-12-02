import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {CameraView, useCameraPermissions} from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';
const {defaults, validServer, readSettings} = require('./src/settings');
const {validCodigo, lookup, enqueue, listarLojas, buscarUsuarios} = require('./src/superus');
const types = ['ean13','ean8','upc_a','itf14'];
const K_LOJA = 'primor.loja.v1';
const K_USER = 'primor.user.v1';

function Btn({title, onPress, disabled, secondary}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,secondary&&s.secondary,disabled&&{opacity:.5}]}>
    <Text style={[s.buttonText,secondary&&{color:'#174b3b'}]}>{title}</Text></Pressable>;
}

function Reader() {
  const [host,setHost]=useState(defaults.host); const [port,setPort]=useState(defaults.port);
  const [draftHost,setDraftHost]=useState(defaults.host); const [draftPort,setDraftPort]=useState(defaults.port);
  const [settingsError,setSettingsError]=useState(''); const [ready,setReady]=useState(false); const [saving,setSaving]=useState(false);
  const [loja,setLoja]=useState(null); // {codigo,nome}
  const [usuario,setUsuario]=useState(null); // {codigo,nome}
  const [lojas,setLojas]=useState([]); const [lojasMsg,setLojasMsg]=useState('');
  const [buscaUser,setBuscaUser]=useState(''); const [usuariosLista,setUsuariosLista]=useState([]); const [userMsg,setUserMsg]=useState('');
  const [ean,setEAN]=useState(''); const [scanning,setScanning]=useState(false); const [torch,setTorch]=useState(false);
  const [permission,requestPermission]=useCameraPermissions(); const [busy,setBusy]=useState(false); const [result,setResult]=useState(null); const [error,setError]=useState(''); const [settings,setSettings]=useState(false);
  const [printing,setPrinting]=useState(false); const [enqueued,setEnqueued]=useState(null);
  const locked=useRef(true); const pending=useRef(false);

  useEffect(()=>{
    let active=true;
    (async()=>{
      try {
        const [rawS,rawL,rawU]=await Promise.all([AsyncStorage.getItem('primor.server.v1'),AsyncStorage.getItem(K_LOJA),AsyncStorage.getItem(K_USER)]);
        if(!active) return;
        const cfg=readSettings(rawS); setHost(cfg.host); setPort(cfg.port);
        if(rawL){const l=JSON.parse(rawL); if(l&&l.codigo)setLoja(l);}
        if(rawU){const u=JSON.parse(rawU); if(u&&u.codigo)setUsuario(u);}
      } catch {}
      finally { if(active) setReady(true); }
    })();
    return ()=>{active=false;};
  },[]);

  function showSettings() {setDraftHost(host);setDraftPort(port);setSettingsError('');setSettings(true);carregarLojas(host,port);}

  async function carregarLojas(h,p){
    if(!validServer({host:h,port:p})){setLojas([]);setLojasMsg('Configure o IP e a porta primeiro.');return;}
    setLojasMsg('Carregando lojas…');
    try { const l=await listarLojas({host:h.trim(),port:Number(p)}); setLojas(l); setLojasMsg(l.length?'':'Nenhuma loja retornada.'); }
    catch(e){ setLojas([]); setLojasMsg(e.message); }
  }

  async function saveServidor(){
    const cfg={host:draftHost.trim(),port:draftPort.trim()};
    if(!validServer(cfg)){setSettingsError('Informe um IPv4 válido e uma porta de 1 a 65535.');return;}
    setSaving(true);
    try{await AsyncStorage.setItem('primor.server.v1',JSON.stringify(cfg));setHost(cfg.host);setPort(cfg.port);setSettingsError('');setResult(null);setEnqueued(null);carregarLojas(cfg.host,cfg.port);}
    catch{setSettingsError('Não foi possível salvar a configuração.');}
    finally{setSaving(false);}
  }

  async function escolherLoja(l){ setLoja(l); try{await AsyncStorage.setItem(K_LOJA,JSON.stringify(l));}catch{} setResult(null);setEnqueued(null); }

  async function procurarUsuarios(){
    const q=buscaUser.trim();
    if(q.length<2){setUserMsg('Digite ao menos 2 letras do nome.');setUsuariosLista([]);return;}
    if(!validServer({host,port})){setUserMsg('Configure o servidor primeiro.');return;}
    setUserMsg('Buscando…');
    try{ const us=await buscarUsuarios({host:host.trim(),port:Number(port),q}); setUsuariosLista(us); setUserMsg(us.length?'':'Nenhum usuário encontrado.'); }
    catch(e){ setUsuariosLista([]); setUserMsg(e.message); }
  }

  async function escolherUsuario(u){ setUsuario(u); try{await AsyncStorage.setItem(K_USER,JSON.stringify(u));}catch{} setUsuariosLista([]);setBuscaUser('');setUserMsg(''); }

  async function consultar(value) {
    if(pending.current||!ready||settings) return;
    locked.current=true; setScanning(false); setTorch(false); setResult(null); setError(''); setEnqueued(null); setEAN(value);
    if(!validCodigo(value)) {setError('Informe um código de barras ou código interno válido.'); return;}
    if(!validServer({host,port})) {setError('Configure o IP e a porta do servidor.'); showSettings(); return;}
    if(!loja) {setError('Escolha a loja no menu ☰.'); showSettings(); return;}
    pending.current=true; setBusy(true);
    try {
      const r=await lookup({host:host.trim(),port:Number(port),codigo:value,loja:loja.codigo});
      setResult(r);
      if(r.status==='not_found') setError(r.dica||'Produto não encontrado.');
    }
    catch(e){setError(e.message);} finally {pending.current=false;setBusy(false);}
  }

  async function adicionar() {
    if(printing||!result||result.status==='not_found') return;
    if(!usuario){setError('Escolha o seu usuário no menu ☰ antes de enviar à fila.');showSettings();return;}
    setPrinting(true); setError('');
    const codigo=result.codigo!=null?String(result.codigo):ean;
    try {
      const r=await enqueue({host:host.trim(),port:Number(port),codigo,loja:loja?loja.codigo:undefined,usuario:usuario.codigo});
      if(r.status==='not_found'){setError('Produto não encontrado para a fila.');}
      else {setEnqueued(r.status); setResult(rr=>rr?{...rr,naFila:true}:rr);}
    }
    catch(e){setError(e.message);} finally {setPrinting(false);}
  }

  async function openScanner(){
    if(busy||!ready||settings)return;
    if(!validServer({host,port})){showSettings();setError('Configure o servidor primeiro.');return;}
    if(!loja){showSettings();setError('Escolha a loja no menu ☰.');return;}
    const granted=permission?.granted || (await requestPermission()).granted;
    if(!granted){setError('A câmera precisa de permissão. Use a digitação manual.');return;}
    locked.current=false;setError('');setScanning(true);
  }

  const achou=result&&result.status!=='not_found';
  const subtitulo=(loja||usuario)
    ? `Loja: ${loja?loja.nome:'—'}  •  Usuário: ${usuario?usuario.nome:'—'}`
    : 'Configure a loja e o usuário no menu ☰';

  return <SafeAreaProvider><SafeAreaView style={s.safe}><ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    <View style={s.header}><View style={s.headerText}><Text style={s.brand}>PRIMOR SUPERMERCADO</Text><Text style={s.heading}>Coletor de Etiquetas</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={settings?'Fechar configurações':'Abrir configurações'} disabled={busy||scanning||!ready||saving} onPress={()=>settings?setSettings(false):showSettings()} style={s.menu}><Text style={s.menuIcon}>{settings?'×':'☰'}</Text></Pressable></View>
    <Text style={s.muted}>{subtitulo}</Text>

    {settings&&<View style={s.card}>
      <Text style={s.product}>Configurações</Text>
      <Text style={s.label}>IP do servidor Superus</Text>
      <TextInput style={s.input} value={draftHost} onChangeText={setDraftHost} placeholder="IP do PC servidor" autoCapitalize="none" autoCorrect={false} editable={!saving}/>
      <Text style={s.label}>Porta HTTP</Text>
      <TextInput style={s.input} keyboardType="number-pad" value={draftPort} onChangeText={setDraftPort} editable={!saving}/>
      {settingsError!==''&&<Text accessibilityRole="alert" style={s.error}>{settingsError}</Text>}
      <Btn title="Salvar servidor" onPress={saveServidor} disabled={saving}/>

      <View style={s.sep}/>
      <Text style={s.label}>Loja {loja?`(atual: ${loja.nome})`:''}</Text>
      {lojasMsg!==''&&<Text style={s.muted}>{lojasMsg}</Text>}
      {lojas.map((l)=><Pressable key={l.codigo} onPress={()=>escolherLoja(l)} style={[s.linha,loja&&loja.codigo===l.codigo&&s.linhaSel]}><Text style={s.linhaTxt}>{l.nome}</Text></Pressable>)}

      <View style={s.sep}/>
      <Text style={s.label}>Usuário {usuario?`(atual: ${usuario.nome})`:''}</Text>
      <View style={s.linhaBusca}>
        <TextInput style={[s.input,{flex:1}]} value={buscaUser} onChangeText={setBuscaUser} placeholder="Nome do usuário" autoCapitalize="characters" autoCorrect={false}/>
        <Btn title="Buscar" secondary onPress={procurarUsuarios}/>
      </View>
      {userMsg!==''&&<Text style={s.muted}>{userMsg}</Text>}
      {usuariosLista.map((u)=><Pressable key={u.codigo} onPress={()=>escolherUsuario(u)} style={s.linha}><Text style={s.linhaTxt}>{u.nome}</Text></Pressable>)}

      <View style={s.sep}/>
      <Btn title="Fechar" secondary onPress={()=>setSettings(false)}/>
      <Text style={s.muted}>Tudo salvo só neste aparelho. Use a rede Wi-Fi da loja.</Text>
    </View>}

    {scanning&&<View style={s.card}><View style={s.camera}><CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{barcodeTypes:types}} onBarcodeScanned={({data})=>{if(locked.current||!validCodigo(data))return;locked.current=true;consultar(data);}}/><View pointerEvents="none" style={s.target}/></View><Text style={s.muted}>Aponte para o código de barras.</Text><Btn title={torch?'Desligar lanterna':'Ligar lanterna'} secondary onPress={()=>setTorch(!torch)}/><Btn title="Cancelar" secondary onPress={()=>{locked.current=true;setScanning(false);setTorch(false);}}/></View>}

    <View style={s.card}>
      <Text style={s.label}>Código de barras ou código interno</Text>
      <View style={s.linhaBusca}>
        <TextInput style={[s.input,{flex:1}]} value={ean} onChangeText={setEAN} keyboardType="number-pad" maxLength={14} editable={!busy&&!scanning&&!settings} placeholder="Digite o código" returnKeyType="search" onSubmitEditing={()=>consultar(ean)}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Consultar preço" disabled={busy||scanning||!ready||settings||!validCodigo(ean)} onPress={()=>consultar(ean)} style={[s.sendBtn,(busy||scanning||!ready||settings||!validCodigo(ean))&&{opacity:.5}]}><Text style={s.sendIcon}>🔍</Text></Pressable>
      </View>
      <Btn title="Escanear código de barras" onPress={openScanner} disabled={busy||scanning||!ready||settings}/>
    </View>

    {busy&&<View style={s.card}><ActivityIndicator color="#177052"/><Text style={s.muted}>Consultando servidor…</Text></View>}
    {error!==''&&<View style={s.card}><Text accessibilityRole="alert" style={s.error}>{error}</Text></View>}

    {achou&&<View style={s.card}>
      {result.name&&<Text style={s.product}>{result.name}</Text>}
      {result.embalagem?<Text style={s.muted}>{result.embalagem}</Text>:null}
      {result.precoPromocional!=null?<>
        <Text style={s.precoAntigo}>de {result.price}</Text>
        <Text style={s.price}>{result.promoPrice}</Text>
        <Text style={s.promoTag}>PROMOÇÃO{result.promoFim?`  •  até ${result.promoFim}`:''}</Text>
      </>:(result.price?<Text style={s.price}>{result.price}</Text>:<Text style={s.semPreco}>SEM PREÇO</Text>)}
      <Text style={s.muted}>Código: {result.codigo!=null?result.codigo:ean}{loja?`  •  ${loja.nome}`:''}</Text>
      {enqueued?<Text accessibilityRole="alert" style={s.ok}>{enqueued==='adicionado'?'✓ Adicionado à fila de etiquetas':'✓ Já estava na fila'}</Text>
        :<><Btn title={printing?'Adicionando…':'Adicionar à fila'} disabled={printing||!usuario} onPress={adicionar}/>
          {!usuario&&<Text style={s.muted}>Escolha o seu usuário no menu ☰ para enviar à fila.</Text>}</>}
      <Btn title="Consultar outro produto" secondary onPress={openScanner} disabled={settings||!ready}/>
    </View>}
  </ScrollView></SafeAreaView></SafeAreaProvider>;
}
export default function App(){return <Reader/>}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#f2f6f4'},page:{padding:20,gap:14},
  header:{flexDirection:'row',alignItems:'center',gap:12},headerText:{flex:1},
  menu:{width:48,height:48,borderRadius:12,backgroundColor:'#e2eee8',alignItems:'center',justifyContent:'center'},menuIcon:{fontSize:27,color:'#174b3b',fontWeight:'700'},
  brand:{fontSize:12,letterSpacing:2,fontWeight:'800',color:'#177052'},heading:{fontSize:28,fontWeight:'800',color:'#112e24'},
  muted:{fontSize:14,color:'#52645d',lineHeight:20},label:{fontSize:13,fontWeight:'700',color:'#455b51'},
  card:{backgroundColor:'white',borderRadius:16,padding:16,gap:10},
  input:{borderWidth:1,borderColor:'#ccd8d1',borderRadius:10,padding:12,fontSize:18,color:'#112e24'},
  button:{backgroundColor:'#17694f',borderRadius:12,padding:15,alignItems:'center'},secondary:{backgroundColor:'#e2eee8'},buttonText:{color:'white',fontSize:16,fontWeight:'700'},
  camera:{height:230,borderRadius:12,overflow:'hidden',justifyContent:'center',alignItems:'center',backgroundColor:'#111'},target:{width:'85%',height:100,borderWidth:2,borderColor:'#fff',borderRadius:12},
  product:{fontWeight:'700',fontSize:23,color:'#112e24'},price:{fontWeight:'900',fontSize:48,color:'#17694f'},
  precoAntigo:{fontSize:18,color:'#8a8f8c',textDecorationLine:'line-through'},
  promoTag:{alignSelf:'flex-start',backgroundColor:'#c62828',color:'white',fontWeight:'800',fontSize:14,paddingHorizontal:10,paddingVertical:4,borderRadius:8,overflow:'hidden'},
  semPreco:{fontWeight:'800',fontSize:20,color:'#a16207'},
  error:{color:'#a42626',fontWeight:'600'},ok:{color:'#177052',fontWeight:'800',fontSize:16},
  sep:{height:1,backgroundColor:'#e2eee8',marginVertical:4},
  linha:{paddingVertical:12,paddingHorizontal:12,borderRadius:10,backgroundColor:'#f2f6f4'},linhaSel:{backgroundColor:'#cfe9dd',borderWidth:1,borderColor:'#17694f'},linhaTxt:{fontSize:16,color:'#112e24',fontWeight:'600'},
  linhaBusca:{flexDirection:'row',gap:8,alignItems:'center'},
  sendBtn:{width:56,height:52,borderRadius:10,backgroundColor:'#17694f',alignItems:'center',justifyContent:'center'},sendIcon:{fontSize:22,color:'white'},
});
