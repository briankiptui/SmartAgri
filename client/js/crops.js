"use strict";
document.addEventListener("DOMContentLoaded", () => {
  const API = "http://localhost:5000/api";
  const $ = id => document.getElementById(id);
  const state = { crops: [], farms: [], catalogCrops: [], varietiesByCrop: new Map(), user: null, ready: false, farmsReady: false, cropsReady: false, catalogReady: false, loading: false, saving: false, redirecting: false, toastTimer: null, varietyRequest: 0 };
  // Built-in fallback keeps variety suggestions available even when the database catalogue is empty.
  const BUILT_IN_VARIETIES = {
    maize: ["H614D", "H6213", "H6210", "DK8031", "DK777", "Pioneer P3812W", "SC Duma 43", "Local maize variety", "Other variety"],
    corn: ["H614D", "H6213", "DK8031", "Local corn variety", "Other variety"],
    beans: ["Rosecoco", "GLP 2 (Rose Coco)", "Canadian Wonder", "Wairimu", "Mwitemania", "Mwezi Moja", "Local bean variety", "Other variety"],
    bean: ["Rosecoco", "Canadian Wonder", "Wairimu", "Mwitemania", "Local bean variety", "Other variety"],
    commonbeans: ["Rosecoco", "Canadian Wonder", "Wairimu", "Mwitemania", "Local bean variety", "Other variety"],
    tomatoes: ["Anna F1", "Rio Grande", "Kilele F1", "Cal J", "Money Maker", "Local tomato variety", "Other variety"],
    tomato: ["Anna F1", "Rio Grande", "Kilele F1", "Cal J", "Money Maker", "Local tomato variety", "Other variety"],
    wheat: ["Kenya Pygmy", "Robin", "Eagle 10", "Kwale", "Njoro BW 2", "Local wheat variety", "Other variety"],
    rice: ["Basmati 370", "IR 2793", "NERICA 1", "Pishori", "Sindano", "Local rice variety", "Other variety"],
    potatoes: ["Shangi", "Tigoni", "Unica", "Dutch Robijn", "Kenya Mpya", "Local potato variety", "Other variety"],
    potato: ["Shangi", "Tigoni", "Unica", "Dutch Robijn", "Kenya Mpya", "Local potato variety", "Other variety"],
    cassava: ["KME 1", "KME 2", "Kibandameno", "Migyera", "Local cassava variety", "Other variety"],
    sorghum: ["Serena", "Gadam", "Sila", "Seredo", "Local sorghum variety", "Other variety"],
    millet: ["KAT FM1", "U-15", "Local millet variety", "Other variety"],
    groundnuts: ["Red Valencia", "ICGV 12991", "CG 7", "Local groundnut variety", "Other variety"],
    groundnut: ["Red Valencia", "ICGV 12991", "CG 7", "Local groundnut variety", "Other variety"],
    onions: ["Red Creole", "Texas Grano", "Jambar F1", "Local onion variety", "Other variety"],
    onion: ["Red Creole", "Texas Grano", "Jambar F1", "Local onion variety", "Other variety"],
    cabbage: ["Gloria F1", "Pruktor F1", "Copenhagen Market", "Local cabbage variety", "Other variety"],
    kale: ["Curly kale", "Thousand Headed", "Local sukuma wiki variety", "Other variety"],
    sukumawiki: ["Thousand Headed", "Curly kale", "Local sukuma wiki variety", "Other variety"],
    carrots: ["Nantes", "Chantenay", "New Kuroda", "Local carrot variety", "Other variety"],
    carrot: ["Nantes", "Chantenay", "New Kuroda", "Local carrot variety", "Other variety"],
    capsicum: ["Yolo Wonder", "California Wonder", "Commandant F1", "Local capsicum variety", "Other variety"],
    pepper: ["Yolo Wonder", "California Wonder", "Local pepper variety", "Other variety"],
    bananas: ["Cavendish", "Apple banana", "Matoke", "Local banana variety", "Other variety"],
    banana: ["Cavendish", "Apple banana", "Matoke", "Local banana variety", "Other variety"],
    avocado: ["Hass", "Fuerte", "Puebla", "Local avocado variety", "Other variety"],
    mango: ["Apple mango", "Ngowe", "Tommy Atkins", "Kent", "Local mango variety", "Other variety"],
    coffee: ["SL28", "SL34", "Ruiru 11", "Batian", "Local coffee variety", "Other variety"],
    tea: ["TRFK 6/8", "TRFK 31/8", "Local tea clone", "Other variety"],
    peas: ["Sugar snap", "Greenfeast", "Local pea variety", "Other variety"],
    cowpeas: ["K80", "M66", "Local cowpea variety", "Other variety"],
    sweetpotato: ["Kakamega", "SPK 004", "Kabode", "Local sweet potato variety", "Other variety"],
    sugarcane: ["NCo 334", "CO 421", "Local sugarcane variety", "Other variety"]
  };
  const normaliseCropKey = value => String(value || "").toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
  function builtInVarietiesFor(name) {
    const key = normaliseCropKey(name);
    if (BUILT_IN_VARIETIES[key]) return BUILT_IN_VARIETIES[key];
    const singular = key.endsWith("s") ? key.slice(0, -1) : key;
    if (BUILT_IN_VARIETIES[singular]) return BUILT_IN_VARIETIES[singular];
    return ["Local " + String(name || "crop").trim() + " variety", "Improved " + String(name || "crop").trim() + " variety", "Other variety"];
  }
  const getToken = () => localStorage.getItem("smartAgriToken") || localStorage.getItem("token");
  const text = value => String(value ?? "");
  const escapeHTML = value => text(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const cropName = c => c.crop_name || c.cropName || c.name || "Unnamed crop";
  const cropStage = c => c.growth_stage || c.growthStage || "";
  const cropFarmId = c => c.farm_id ?? c.farmId ?? c.farm?.id ?? "";
  const cropPlanting = c => c.planting_date || c.plantingDate || "";
  const cropHarvest = c => c.expected_harvest_date || c.expectedHarvestDate || "";
  const farmName = f => f.farm_name || f.farmName || f.name || `Farm ${f.id}`;
  const lookupFarm = c => state.farms.find(f => text(f.id) === text(cropFarmId(c)));
  const farmLabel = c => c.farm_name || c.farmName || lookupFarm(c) && farmName(lookupFarm(c)) || "Farm unavailable";
  const farmLocation = c => c.location || lookupFarm(c)?.location || "";
  const inputDate = value => { if (!value) return ""; const match = text(value).match(/^\d{4}-\d{2}-\d{2}/); return match ? match[0] : ""; };
  const displayDate = value => { const v = inputDate(value); if (!v) return "—"; const d = new Date(`${v}T12:00:00`); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, {day:"numeric",month:"short",year:"numeric"}); };
  const toArray = (data, key) => { if (Array.isArray(data)) return data; if (Array.isArray(data?.[key])) return data[key]; if (Array.isArray(data?.data?.[key])) return data.data[key]; if (Array.isArray(data?.data)) return data.data; return []; };
  function logOut() { if (state.redirecting) return; state.redirecting = true; ["smartAgriToken","smartAgriUser","smartAgriFarmerId","smartAgriDashboard","token","user","smartAgriCurrentSection"].forEach(k => localStorage.removeItem(k)); location.href = "login.html"; }
  async function request(path, opts={}) {
    const token = getToken(); if (!token) { logOut(); throw Error("Please log in again."); }
    let response;
    try { response = await fetch(`${API}${path}`, { ...opts, headers: {Accept:"application/json", ...(opts.body && !(opts.body instanceof FormData) ? {"Content-Type":"application/json"} : {}), ...opts.headers, Authorization:`Bearer ${token}`}, signal: opts.signal || AbortSignal.timeout(20000) }); }
    catch (err) { throw Error(err.name === "TimeoutError" ? "Request timed out. Check your server." : "Cannot connect to SmartAgri. Check that the backend is running on port 5000."); }
    let data = {}; try { data = await response.json(); } catch {}
    if (response.status === 401) { logOut(); throw Error("Your session expired. Please sign in again."); }
    if (!response.ok || data?.success === false) throw Error(data.message || data.error || `Request failed (HTTP ${response.status}).`);
    return data;
  }
  function notify(msg, error=false) { const el=$("cropsToast"); el.textContent=msg; el.className=`toast visible${error?' error':''}`; clearTimeout(state.toastTimer); state.toastTimer=setTimeout(()=>el.classList.remove("visible"),4500); }
  function renderUser(u) {
    if (!u || typeof u !== "object") return; state.user=u;
    const name=u.full_name || u.fullName || u.name || "Farmer";
    $("headerUserName").textContent=name;
    $("headerUserRole").textContent=u.role || "Farmer account";
    $("headerAvatar").textContent=name.trim().charAt(0).toUpperCase() || "F";
    $("accountName").textContent=name;
    $("accountFarmerId").textContent=u.farmer_id || u.farmerId || "—";
    $("accountEmail").textContent=u.email || "—";
    $("accountRole").textContent=u.role || "Farmer";
  }
  async function loadUser() {
    try { const cached=localStorage.getItem("smartAgriUser"); if (cached) renderUser(JSON.parse(cached)); } catch {}
    try { const r=await request("/auth/me"); const u=r.user || r.farmer || r.data?.user || r.data || r; renderUser(u); localStorage.setItem("smartAgriUser",JSON.stringify(u)); }
    catch(err){ if (!state.redirecting) console.warn("Profile could not refresh:",err.message); }
  }
  function fillFarmOptions() {
    const field=$("cropFarmId"), filter=$("cropFarmFilter"); const selected=field.value, filtered=filter.value;
    const options=state.farms.slice().sort((a,b)=>farmName(a).localeCompare(farmName(b)));
    field.replaceChildren(new Option(state.farmsReady && state.farms.length ? "Select a farm" : "No farms available — register one first", ""));
    filter.replaceChildren(new Option("All farms","all"));
    for(const f of options){ field.add(new Option(`${farmName(f)}${f.location ? ' · '+f.location : ''}`,text(f.id))); filter.add(new Option(farmName(f),text(f.id))); }
    if (options.some(f=>text(f.id)===selected)) field.value=selected;
    filter.value=options.some(f=>text(f.id)===filtered)?filtered:"all";
  }
  // Crop and variety dropdowns are populated from the SmartAgri catalogue API.
  function catalogueItems(response, key) {
    const aliases = key === "crops" ? [response?.cropCatalog, response?.crop_catalog, response?.catalog, response?.data?.cropCatalog, response?.data?.crop_catalog] : [response?.cropVarieties, response?.crop_varieties, response?.data?.cropVarieties, response?.data?.crop_varieties];
    const arrays = [response?.[key], response?.data?.[key], response?.data, response?.result?.[key], response?.items, ...aliases];
    for (const value of arrays) if (Array.isArray(value)) return value;
    return [];
  }

  function catalogueCropName(item) {
    return text(item?.crop_name || item?.cropName || item?.name || item?.crop || "").trim();
  }

  function catalogueCropId(item) {
    return item?.id ?? item?.crop_id ?? item?.cropId ?? "";
  }

  function setCropNameOptions(selectedValue = "") {
    const input = $("cropName");
    const current = text(selectedValue).trim();
    const list = $("cropNameOptions");
    if (list) {
      const names = new Set(state.catalogCrops.map(catalogueCropName).filter(Boolean));
      Object.keys(BUILT_IN_VARIETIES).forEach(name => names.add(name.replace(/\b\w/g, c => c.toUpperCase())));
      [...names].sort((a,b) => a.localeCompare(b)).forEach(name => {
        if (![...list.options].some(option => option.value.toLowerCase() === name.toLowerCase())) list.appendChild(new Option(name, name));
      });
    }
    input.value = current;
    input.disabled = false;
  }

  async function loadCropCatalog(selectedValue = "") {
    const select = $("cropName");
    try {
      const response = await request("/crop-catalog");
      state.catalogCrops = catalogueItems(response, "crops");
      state.catalogReady = true;
      setCropNameOptions(selectedValue || select.value);
      select.disabled = false;
      if (select.value.trim()) await loadVarietiesForCrop(select.value, $("cropVariety").dataset.currentValue || "");
    } catch (error) {
      state.catalogReady = false;
      select.disabled = false;
      // Catalogue failure is non-fatal: built-in crop/variety suggestions remain available.
      if (select.value.trim()) await loadVarietiesForCrop(select.value, $("cropVariety").dataset.currentValue || "");
      console.error("Crop catalogue could not be loaded:", error.message);
      notify(`Could not load crop catalogue: ${error.message}`, true);
    }
  }

  function setVarietyOptions(varieties, selectedValue = "", placeholder = "Select a variety") {
    const select = $("cropVariety");
    const existing = text(selectedValue).trim();
    select.replaceChildren(new Option(placeholder, ""));
    const names = [];
    for (const item of varieties) {
      const name = (typeof item === "string" ? item : item?.variety_name || item?.varietyName || item?.name || item?.variety || "").trim();
      if (name && !names.some(value => value.toLowerCase() === name.toLowerCase())) names.push(name);
    }
    names.sort((a, b) => a.localeCompare(b)).forEach(name => select.add(new Option(name, name)));
    if (existing && ![...select.options].some(option => option.value === existing)) {
      select.add(new Option(`${existing} (saved variety)`, existing));
    }
    select.value = existing && [...select.options].some(option => option.value === existing) ? existing : "";
    select.disabled = names.length === 0 && !existing;
  }

  async function loadVarietiesForCrop(name, selectedValue = "") {
    const select = $("cropVariety");
    const cropNameValue = text(name).trim();
    const requestNumber = ++state.varietyRequest;
    if (!cropNameValue) {
      setVarietyOptions([], "", "Type a crop name first");
      select.disabled = true;
      return;
    }

    // Show immediate local suggestions first so the field works even if the API/catalogue is empty.
    const fallback = builtInVarietiesFor(cropNameValue);
    setVarietyOptions(fallback, selectedValue, "Choose a variety");
    select.disabled = false;
    $("cropFormMessage").textContent = "Choose a listed variety. If your exact variety is not listed, choose Other variety.";

    const catalogCrop = state.catalogCrops.find(item => catalogueCropName(item).toLocaleLowerCase() === cropNameValue.toLocaleLowerCase());
    if (!catalogCrop) return;

    try {
      const key = text(catalogueCropId(catalogCrop));
      if (!key) return;
      let varieties = Array.isArray(catalogCrop.varieties) ? catalogCrop.varieties : state.varietiesByCrop.get(key);
      if (!varieties) {
        const response = await request(`/crop-catalog/${encodeURIComponent(key)}/varieties`);
        varieties = catalogueItems(response, "varieties");
        state.varietiesByCrop.set(key, varieties);
      }
      if (requestNumber !== state.varietyRequest) return;
      // Merge verified database options with built-in suggestions instead of hiding either source.
      const combined = [...varieties, ...fallback];
      setVarietyOptions(combined, selectedValue, "Choose a variety");
      select.disabled = false;
      $("cropFormMessage").textContent = "Select the closest matching variety. Choose Other variety if yours is not listed.";
    } catch (error) {
      if (requestNumber !== state.varietyRequest) return;
      console.warn("Using built-in variety suggestions because the catalogue request failed:", error.message);
      setVarietyOptions(fallback, selectedValue, "Choose a variety");
      select.disabled = false;
      $("cropFormMessage").textContent = "Showing built-in suggestions because the variety catalogue is unavailable. Choose Other variety if needed.";
    }
  }

  function fillStageOptions() {
    const el=$("cropStageFilter"), selected=el.value;
    const stages=[...new Set(state.crops.map(cropStage).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    el.replaceChildren(new Option("All growth stages","all"));
    stages.forEach(s=>el.add(new Option(s,s)));
    el.value=stages.includes(selected)?selected:"all";
  }
  function updateSummary() {
    $("totalCrops").textContent=state.crops.length.toLocaleString();
    $("farmsWithCrops").textContent=new Set(state.crops.map(cropFarmId).filter(v=>v!==""&&v!=null).map(text)).size.toLocaleString();
    $("growingCrops").textContent=state.crops.filter(c=>!(/harvest/i).test(cropStage(c))).length.toLocaleString();
    const start=new Date(); start.setHours(0,0,0,0); const cutoff=new Date(start);cutoff.setDate(cutoff.getDate()+30);
    $("upcomingHarvests").textContent=state.crops.filter(c=>{ if(/harvest/i.test(cropStage(c))) return false;const v=inputDate(cropHarvest(c));if(!v)return false;const d=new Date(`${v}T12:00:00`);return d>=start&&d<cutoff; }).length.toLocaleString();
  }
  function icon(name) { const n=name.toLowerCase(); if(n.includes("maize")||n.includes("corn"))return "🌽"; if(n.includes("wheat")||n.includes("rice"))return "🌾"; if(n.includes("tomato"))return "🍅"; if(n.includes("potato"))return "🥔"; if(n.includes("bean")||n.includes("pea"))return "🫘"; if(n.includes("banana"))return "🍌"; if(n.includes("kale")||n.includes("cabbage"))return "🥬";return "🌱"; }
  function filteredCrops() {
    const q=$("cropSearch").value.trim().toLocaleLowerCase(), fid=$("cropFarmFilter").value, stage=$("cropStageFilter").value, sort=$("cropSort").value;
    const output=state.crops.filter(c => {
      const haystack=[cropName(c), c.variety, farmLabel(c), farmLocation(c), cropStage(c)].join(" ").toLocaleLowerCase();
      return (!q||haystack.includes(q)) && (fid==="all"||text(cropFarmId(c))===fid) && (stage==="all"||cropStage(c)===stage);
    });
    if(sort==="name")output.sort((a,b)=>cropName(a).localeCompare(cropName(b)));
    else if(sort==="harvest")output.sort((a,b)=>(inputDate(cropHarvest(a))||"9999").localeCompare(inputDate(cropHarvest(b))||"9999"));
    else output.sort((a,b)=>Number(b.id)-Number(a.id));
    return output;
  }
  function rowHTML(c) {
    const name=cropName(c), stage=cropStage(c), isHarvest=/harvest/i.test(stage);
    const badgeClass=!stage?"unspecified":isHarvest?"harvest":"";
    const id=escapeHTML(c.id);
    return `<tr><td><div class="crop-name"><span class="crop-mark" aria-hidden="true">${icon(name)}</span><div><strong>${escapeHTML(name)}</strong><small>${escapeHTML(c.variety||"Variety not recorded")}</small></div></div></td><td><span class="farm-name">${escapeHTML(farmLabel(c))}</span>${farmLocation(c)?`<small class="farm-location">${escapeHTML(farmLocation(c))}</small>`:""}</td><td><span class="stage ${badgeClass}">${escapeHTML(stage||"Not specified")}</span></td><td>${escapeHTML(displayDate(cropPlanting(c)))}</td><td>${escapeHTML(displayDate(cropHarvest(c)))}</td><td><div class="row-actions"><a href="crop-intelligence.html?id=${encodeURIComponent(c.id)}" title="Analyze ${escapeHTML(name)}">✳ Analyze</a><button type="button" data-action="edit" data-id="${id}">Edit</button><button type="button" class="delete" data-action="delete" data-id="${id}">Delete</button></div></td></tr>`;
  }
  function renderTable() {
    updateSummary();const data=filteredCrops(), tbody=$("cropsTableBody");
    $("cropCountLabel").textContent=`${data.length} of ${state.crops.length} crops`;
    $("tableFootnote").textContent=`Showing ${data.length} of ${state.crops.length} registered crop record${state.crops.length===1?"":"s"}.`;
    if(!state.crops.length){
      tbody.innerHTML=`<tr><td colspan="6" class="table-state"><strong>${state.farms.length?"No crops registered yet":"Start by registering a farm"}</strong><br>${state.farms.length?"Add your first crop to begin tracking growing details.":"You need at least one farm before adding crops."}<div class="empty-actions">${state.farms.length?'<button type="button" class="btn btn-primary" data-action="add">＋ Add crop</button>':'<a href="farms.html" class="btn btn-primary">Open My Farms →</a>'}</div></td></tr>`;return;
    }
    tbody.innerHTML=data.length?data.map(rowHTML).join(""):`<tr><td colspan="6" class="table-state">No crops match your search or filters.<br>Change your filters to see more records.</td></tr>`;
  }
  function showLoadError(msg){$("cropsTableBody").innerHTML=`<tr><td colspan="6" class="table-state">${escapeHTML(msg)}<br><button class="btn btn-outline empty-actions" type="button" data-action="retry">Try again</button></td></tr>`;$("cropCountLabel").textContent="Unavailable";$("tableFootnote").textContent="Records could not be loaded.";}
  async function reload() {
    if(state.loading)return;state.loading=true;$("refreshCropsBtn").disabled=true;
    $("cropsTableBody").innerHTML='<tr><td colspan="6" class="table-state">Loading your crop records…</td></tr>';
    try {
      const results=await Promise.allSettled([request("/farms"),request("/crops")]);
      if(state.redirecting)return;
      const [farms,crops]=results;
      state.farmsReady=farms.status==="fulfilled";state.cropsReady=crops.status==="fulfilled";
      if(state.farmsReady)state.farms=toArray(farms.value,"farms");
      if(state.cropsReady)state.crops=toArray(crops.value,"crops");
      fillFarmOptions();fillStageOptions();
      if(!state.cropsReady){showLoadError(crops.reason?.message||"Unable to load crops.");notify("Could not load crop records.",true);return;}
      if(!state.farmsReady)notify("Farm list unavailable. Try Refresh before adding a crop.",true);
      renderTable();
    }catch(e){if(!state.redirecting){showLoadError(e.message);notify(e.message,true);}}
    finally{state.loading=false;$("refreshCropsBtn").disabled=false;}
  }
  let lastFocus=null;
  function setModal(modal,open){modal.classList.toggle("hidden",!open);modal.setAttribute("aria-hidden",text(!open));document.body.classList.toggle("modal-open",!!document.querySelector('.modal:not(.hidden)'));if(open){lastFocus=document.activeElement;modal.querySelector('input:not([type="hidden"]),button')?.focus();}else if(lastFocus?.isConnected){lastFocus.focus();}}
  function openCrop(c=null) {
    if(!state.farmsReady){notify("Farm data has not loaded. Refresh and try again.",true);return;}
    if(!state.farms.length){notify("Register a farm before adding crops.",true);return;}
    $("cropForm").reset();$("cropFormMessage").textContent="";
    $("cropId").value=c?.id??"";
    $("cropFarmId").value=c?text(cropFarmId(c)):"";
    setCropNameOptions(c?cropName(c):"");
    $("cropName").value=c?cropName(c):"";
    const savedVariety = c?.variety || c?.crop_variety || "";
    $("cropVariety").dataset.currentValue = savedVariety;
    setVarietyOptions([], savedVariety, c ? "Loading saved variety…" : "Select a crop name first");
    $("cropVariety").disabled = true;
    $("plantingDate").value=inputDate(c?cropPlanting(c):"");
    $("expectedHarvestDate").value=inputDate(c?cropHarvest(c):"");
    const stage=c?cropStage(c):""; const sel=$("growthStage");
    if(stage && ![...sel.options].some(o=>o.value===stage))sel.add(new Option(stage,stage));sel.value=stage;
    $("cropModalTitle").textContent=c?"Edit crop":"Add new crop";
    $("saveCropBtn").textContent=c?"Update crop":"Save crop";
    setModal($("cropModal"),true);
    $("cropName").focus();
    if (state.catalogReady) loadVarietiesForCrop(c ? cropName(c) : $("cropName").value, savedVariety);
    else loadCropCatalog(c ? cropName(c) : "").then(() => loadVarietiesForCrop(c ? cropName(c) : $("cropName").value, savedVariety));
  }
  function closeCrop(){if(state.saving)return;setModal($("cropModal"),false);}
  async function saveCrop(e) {
    e.preventDefault();if(state.saving)return;
    const id=$("cropId").value, farmId=$("cropFarmId").value, name=$("cropName").value.trim(), planted=$("plantingDate").value, harvest=$("expectedHarvestDate").value;
    const error=$("cropFormMessage");error.textContent="";
    if(!farmId||!name){error.textContent="Select a farm and crop name.";return;}
    if(!$("cropVariety").value){error.textContent="Select a variety for this crop. If no varieties appear, check the crop catalogue and crop_varieties table.";return;}
    if(planted&&harvest&&harvest<planted){error.textContent="Expected harvest cannot be before the planting date.";return;}
    const body={farm_id:Number(farmId),crop_name:name,variety:$("cropVariety").value||null,planting_date:planted||null,expected_harvest_date:harvest||null,growth_stage:$("growthStage").value||null};
    const btn=$("saveCropBtn");state.saving=true;btn.disabled=true;btn.textContent=id?"Updating…":"Saving…";
    try {await request(id?`/crops/${encodeURIComponent(id)}`:"/crops",{method:id?"PUT":"POST",body:JSON.stringify(body)});state.saving=false;setModal($("cropModal"),false);await reload();notify(id?"Crop updated successfully.":"Crop registered successfully.");}
    catch(err){error.textContent=err.message;notify(err.message,true);}
    finally{state.saving=false;btn.disabled=false;btn.textContent=id?"Update crop":"Save crop";}
  }
  async function deleteCrop(id) {
    const c=state.crops.find(x=>text(x.id)===text(id));if(!c)return;
    if(!confirm(`Permanently delete ${cropName(c)}? This cannot be undone.`))return;
    try {await request(`/crops/${encodeURIComponent(id)}`,{method:"DELETE"});state.crops=state.crops.filter(x=>text(x.id)!==text(id));fillStageOptions();renderTable();notify("Crop deleted successfully.");}
    catch(e){notify(e.message,true);}
  }
  $("cropsTableBody").addEventListener("click",e=>{
    const btn=e.target.closest("[data-action]");if(!btn)return;
    const action=btn.dataset.action;
    if(action==="edit"){const c=state.crops.find(x=>text(x.id)===btn.dataset.id);if(c)openCrop(c);}
    else if(action==="delete")deleteCrop(btn.dataset.id);
    else if(action==="add")openCrop();
    else if(action==="retry")reload();
  });
  $("refreshCropsBtn").addEventListener("click",reload);
  $("openAddCropBtn").addEventListener("click",()=>openCrop());
  $("cropForm").addEventListener("submit",saveCrop);
  let cropNameTimer = null;
  $("cropName").addEventListener("input", () => {
    $("cropVariety").dataset.currentValue = "";
    const typedName = $("cropName").value.trim();
    clearTimeout(cropNameTimer);
    if (!typedName) { setVarietyOptions([], "", "Type a crop name first"); $("cropVariety").disabled = true; return; }
    // Populate the dropdown immediately as the farmer types.
    setVarietyOptions(builtInVarietiesFor(typedName), "", "Choose a variety");
    $("cropVariety").disabled = false;
    $("cropFormMessage").textContent = "Choose a variety from the list. Suggestions update as you type the crop name.";
    cropNameTimer = setTimeout(() => loadVarietiesForCrop(typedName), 250);
  });
  $("closeCropModal").addEventListener("click",closeCrop);
  $("cancelCropBtn").addEventListener("click",closeCrop);
  $("settingsBtn").addEventListener("click",()=>setModal($("accountModal"),true));
  $("profileButton").addEventListener("click",()=>setModal($("accountModal"),true));
  $("closeAccountBtn").addEventListener("click",()=>setModal($("accountModal"),false));
  $("logoutBtn").addEventListener("click",logOut);
  ["cropSearch","cropFarmFilter","cropStageFilter","cropSort"].forEach(id=>$(id).addEventListener(id==="cropSearch"?"input":"change",renderTable));
  document.querySelectorAll(".modal").forEach(m=>m.addEventListener("click",e=>{if(e.target===m && !(m.id==="cropModal"&&state.saving))setModal(m,false);}));
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){const m=document.querySelector(".modal:not(.hidden)");if(m&&!(m.id==="cropModal"&&state.saving))setModal(m,false);} if(e.key==="Tab"){const m=document.querySelector(".modal:not(.hidden)");if(!m)return;const els=[...m.querySelectorAll('button:not(:disabled),a[href],input:not([type="hidden"]):not(:disabled),select:not(:disabled)')].filter(el=>el.offsetParent!==null);if(!els.length)return;const first=els[0],last=els[els.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
  $("currentDate").textContent=new Date().toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short",year:"numeric"});
  if(!getToken()){logOut();return;}
  loadUser();reload();loadCropCatalog();
});
