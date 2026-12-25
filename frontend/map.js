// Offline district boundaries from Natural Earth. Street tiles are optional.
let boundaries, streetLayer;
const towns=[
  ['Negombo',7.211,79.828],['Colombo',6.923,79.83],['Kandy',7.29,80.63],
  ['Gampaha',7.086,80.03],['Ja-Ela',7.074,79.857],['Wattala',6.98,79.86],
  ['Katunayake',7.162,79.936],['Jaffna',9.66,80.02],['Galle',6.04,80.22],
  ['Trincomalee',8.58,81.21],['Matara',5.95,80.55],['Kalutara',6.58,79.96],
  ['Kurunegala',7.48,80.36],['Chilaw',7.57,79.79],['Avissawella',6.95,80.21]
];
function clearMap(){const old=activeMap;activeMap=null;streetLayer=null;if(old){try{old.remove()}catch(e){console.warn(e)}}}
function categoryIcon(id){return ['CircleAlert','Waves','Flame','HeartPulse','Mountain','CarFront','CloudLightning','HardHat','Waves','Activity'][id]||'TriangleAlert'}
function mapNode(big=false){
  return `<div class="mapwrap ${big?'big':''}"><div id="map" aria-label="Interactive incident map"></div>
    <div class="maptools">${square('fit','Expand','Fit all markers')}${square('tiles','Layers','Toggle online street map')}</div>
    </div><div class="legend"><span><i class="pinred"></i> Critical</span><span><i class="pinorange"></i> High</span><span><i class="pinblue"></i> Other</span><span><i class="pingreen"></i> Shelter</span>${big?'<span>+ Hospital</span>':''}</div>`;
}
let fitBounds;
function putMap(reports,sites,alerts=[],big=false,positions=[]){
  const map=activeMap=L.map('map',{zoomSnap:0.2,scrollWheelZoom:big,minZoom:2,maxZoom:18,attributionControl:false,zoomAnimation:false}).setView([7.75,80.7],7);
  L.control.attribution({prefix:false}).addAttribution('Natural Earth · Incident map').addTo(map);
  const background=L.layerGroup().addTo(map);
  L.geoJSON(boundaries,{interactive:false,style:{color:'#aac4c4',weight:1.2,fillColor:'#e5f0e8',fillOpacity:1}}).addTo(background);
  // Approximate town labels on the offline layer.
  const labels=L.layerGroup().addTo(background);
  function labelMap(){
    labels.clearLayers();
    const zoom=map.getZoom();
    for(const [name,lat,lon] of towns){
      if(zoom<9&&['Wattala','Ja-Ela','Gampaha','Katunayake'].includes(name))continue;
      if(zoom<8&&['Negombo','Avissawella','Kalutara','Matara','Chilaw'].includes(name))continue;
      L.marker([lat,lon],{interactive:false,keyboard:false,zIndexOffset:-2000,
        icon:L.divIcon({className:'town',html:esc(name),iconSize:[94,20],iconAnchor:['Negombo','Wattala','Ja-Ela'].includes(name)?[97,10]:['Gampaha','Katunayake'].includes(name)?[3,10]:[47,10]})}).addTo(labels);
    }
  }
  map.on('zoomend',labelMap);
  const points=[];
  const pin=(lat,lon,name,color,glyph,cmd,details='')=>{
    points.push([+lat,+lon]);
    const marker=L.marker([lat,lon],{title:name,icon:L.divIcon({iconSize:[32,32],className:'point '+color,html:icon(glyph,17)})}).addTo(map);
    marker.bindPopup('<strong>'+esc(name)+'</strong><br>'+esc(details)+(cmd?'<br>'+btn('View details',cmd,'link'):''));
  };
  for(const r of reports){
    pin(r.latitude,r.longitude,r.title,r.severity,categoryIcon(r.category_id),'detail:'+r.report_id,r.location+' · '+human(r.severity));
  }
  for(const a of alerts){
    L.circle([a.latitude,a.longitude],{radius:Number(a.radius_km)*1000,weight:1.5,dashArray:'5 5',interactive:false,
      color:a.severity==='critical'?'#e65c57':'#e89449',fillOpacity:0.1}).addTo(map);
    if(!reports.some(r=>r.report_id===a.report_id))pin(a.latitude,a.longitude,a.title,a.severity,'Siren','detail:'+a.report_id,a.location);
  }
  for(const s of sites.filter(s=>s.available_spaces>0)){
    pin(s.latitude,s.longitude,s.shelter_name,'open','House','site:'+s.shelter_id,s.available_spaces+' spaces');
  }
  for(const t of positions)pin(t.latitude,t.longitude,t.team_name,'unit','Truck','detail:'+t.report_id,human(t.status)+' · Last update '+fmt(t.recorded_at));
  fitBounds=()=>points.length?map.fitBounds(points,{padding:[45,45],maxZoom:13}):map.setView([7.75,80.7],7);
  fitBounds();labelMap();
  requestAnimationFrame(()=>{if(map===activeMap)map.invalidateSize()});
}
actions.fit=()=>fitBounds();
actions.tiles=()=>{
  if(streetLayer){activeMap.removeLayer(streetLayer);streetLayer=null;toast('Offline district map');return}
  if(!confirm('Street tiles use the internet and share the map area with OpenStreetMap. Continue?'))return;
  streetLayer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'});
  streetLayer.once('tileerror',()=>toast('Street tiles unavailable. Use the offline map.',true));
  streetLayer.addTo(activeMap);
};
async function mapData(){
  const [reports,sites,alerts,data]=await Promise.all([
    getReports(),api('shelters'),api('alerts/active'),boundaries||fetch('lanka.json').then(r=>r.json())]);
  boundaries=data;
  const open=reports.filter(r=>!['resolved','rejected'].includes(r.status));
  return {reports,open,sites:sites.shelters,alerts:alerts.alerts};
}
async function mapPage(){
  const m=await mapData();
  const units=civilian()?[]:(await api('dispatch/positions')).positions;
  const list=units.length?panel('Last reported team positions',table(['Unit','Incident','Progress','Coordinates','Last update'],
    units.map(t=>`<tr><td>${esc(t.team_name)}</td><td>${btn('#'+t.report_id,'manage:'+t.report_id,'link')}</td><td>${badge(t.status)}</td>
    <td>${Number(t.latitude).toFixed(5)}, ${Number(t.longitude).toFixed(5)}</td><td>${fmt(t.recorded_at)}</td></tr>`).join(''))):'';
  return {html:heading('Incident map','Select a marker to see details. Circles show active alert areas.')+
    '<button hidden id="mapChange" data-do="refresh">New activity · Refresh map</button>'+panel('Area overview',mapNode(true),btn('Refresh','refresh','link','RefreshCw'))+list+
    '<p class="note">The offline map shows approximate district boundaries. The layers button adds online street tiles. Locations are approximate and not yet verified. Confirm with officers or call 117 before travelling.</p>',
    mount:()=>putMap(m.open,m.sites,m.alerts,true,units)};
}
async function overview(){
  const m=await mapData();
   
  const pending=m.open.filter(r=>r.status==='pending');
  const extra=await api(civilian()?'notifications/unread-count':isAdmin()?'admin/summary':'analytics/resources');
  const metrics=civilian()?[
    ['My reports',m.reports.length,'FileText','blue','All submissions'],
    ['In review',pending.length,'Clock3','gold','Awaiting verification'],
    ['Unread alerts',extra.unread_count,'BellRing','red','Active alerts only'],
    ['Open shelters',m.sites.length,'House','green','Space available']
  ]:[
    ['Open incidents',m.open.length,'ClipboardList','blue','Across all areas'],
    ['Pending review',pending.length,'Clock3','gold','Awaiting verification'],
    ['Active alerts',m.alerts.length,'Siren','red','Current broadcasts'],
    isAdmin()?['Active users',extra.active,'Users','green',extra.total+' registered accounts']:
      ['Available teams',extra.teams.available,'Ambulance','green',extra.teams.busy+(extra.teams.busy===1?' team deployed':' teams deployed')]
  ];
  const list=civilian()?m.alerts.map(a=>({...a,category_id:0})):pending.sort((a,b)=>
    ['critical','high','medium','low'].indexOf(a.severity)-['critical','high','medium','low'].indexOf(b.severity));
  const attention=list.slice(0,4).map(r=>`<button class="task" data-do="detail:${r.report_id}">${stamp(categoryIcon(r.category_id),tone(r.severity))}<span><b>${esc(r.title)}</b><small>${esc(r.location)} · ${esc(human(r.severity))}</small></span>${icon('ChevronRight',16)}</button>`).join('');
  return {html:heading(civilian()?'My dashboard':isAdmin()?'System overview':'Incident overview',
    new Date().toLocaleDateString('en-GB',{weekday:'long',month:'long',day:'numeric',year:'numeric'})+'  ·  Sri Lanka',isAdmin()?btn('Manage users','go:users','primary','Users'):reportBtn())+
    '<div class="metrics">'+metrics.map(x=>metric(...x)).join('')+'</div>'+
    '<div class="overviewgrid">'+panel('Incident map',mapNode(),btn('Open map','go:map','link','ArrowUpRight'),'mapcard')+
    panel(civilian()?'Local alerts':'Review queue',attention||empty(civilian()?'No current alerts.':'All reports reviewed.'),
      btn('View all',civilian()?'go:alerts':'go:incidents','link'),'queuecard')+'</div>'+
    panel(civilian()?'Recent reports':'Recent incidents',reportTable(m.reports.slice(0,5)),btn('View all','go:incidents','link')),
    mount:()=>putMap(m.open,m.sites.filter(s=>!m.open.length||m.open.some(r=>Math.abs(s.latitude-r.latitude)<0.35&&Math.abs(s.longitude-r.longitude)<0.35)),m.alerts)};
}
