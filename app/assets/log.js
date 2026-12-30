/* Loaded first, so it catches trouble anywhere later. Notes which buttons were used, never what was typed or where. */
(function(){
'use strict';
let n=0;window.LOG=t=>{if(n++<400&&window.Native&&Native.log)try{Native.log(String(t))}catch(e){}};
window.addEventListener('error',e=>LOG('ERROR '+(e.message||'could not load '+((e.target&&(e.target.src||e.target.href))||'something'))+(e.filename?' at '+e.filename.split('/').pop()+':'+e.lineno+':'+e.colno:'')+(e.error&&e.error.stack?'\n'+e.error.stack:'')),true);
window.addEventListener('unhandledrejection',e=>LOG('ERROR in background: '+(e.reason&&(e.reason.stack||e.reason.message)||e.reason)));
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(b)LOG('tap '+(b.id||b.dataset.a||(b.closest('#modeBtns')?b.textContent.slice(0,30):'button')))},true);
})();
