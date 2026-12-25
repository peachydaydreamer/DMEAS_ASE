// Password recovery
actions.forgot=()=>dialog('Reset password',`<form data-form="forgot">${field('Email address','email','','email','required')}${submit('Send code','Send')}</form>`);
forms.forgot=async data=>{
  await api('auth/forgot','POST',data);
  dialog('Enter your code',`<p>If the account exists, a code was sent by SMS.</p><form data-form="reset"><input type="hidden" name="email" value="${esc(data.email)}">${field('6-digit code','code','','text','required inputmode="numeric"')}${field('New password','password','','password','required minlength="8"')}${submit('Change password','Send')}</form>`);
};
forms.reset=async data=>{await api('auth/reset','POST',data);closeDialog();toast('Password changed. Please sign in.')};

// Simpler report form: automatic GPS, no coordinates to type
const fullReport=actions.report;
actions.report=async()=>{
  await fullReport();
  const box=$('.coord'),f=box.closest('form'),el=f.elements;
  el.title.required=false;el.title.closest('label').hidden=true;el.severity.value='high';
  [...box.children].forEach(c=>c.hidden=true);
  const towns={Colombo:[6.93,79.85],Negombo:[7.21,79.84],Kandy:[7.29,80.63],Galle:[6.03,80.22],Jaffna:[9.66,80.02],Trincomalee:[8.59,81.21],Batticaloa:[7.73,81.70],Kurunegala:[7.49,80.36],Anuradhapura:[8.31,80.40],Badulla:[6.99,81.06],Ratnapura:[6.68,80.40]};
  box.insertAdjacentHTML('beforeend','<p role="status">Finding your location…</p><label>Nearest big town<select><option value="">Choose if location is not found</option>'+Object.keys(towns).map(t=>'<option>'+t+'</option>').join('')+'</select></label>');
  const status=box.querySelector('[role=status]'),pick=box.querySelector('label select');
  pick.onchange=()=>{if(towns[pick.value])fillPoint(...towns[pick.value],'manual')};
  actions.gps().then(()=>{status.textContent='✅ Location found';pick.closest('label').hidden=true})
    .catch(()=>status.textContent='Location not found. Choose your nearest town.');
};
const sendReport=forms.report;
forms.report=async(data,f,fd)=>{
  if(!fd.get('latitude'))throw Error('Wait for your location or choose a town.');
  fd.set('title',(f.elements.category_id.selectedOptions[0].text+' at '+data.location).slice(0,150));
  // Shrink large photos for slow connections
  const m=data.media;
  if(m.size>300000&&m.type.startsWith('image/')){
    const img=await createImageBitmap(m),k=Math.min(1,1280/Math.max(img.width,img.height));
    const c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    const small=new File([await new Promise(r=>c.toBlob(r,'image/jpeg',0.7))],'photo.jpg',{type:'image/jpeg'});
    fd.set('media',small);data.media=small;
  }
  await sendReport(data,f,fd);
};
