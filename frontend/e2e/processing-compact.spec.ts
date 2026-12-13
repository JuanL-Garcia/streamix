import {test,expect} from '@playwright/test'
for(const [width,locale] of [[390,'es'],[768,'en'],[1366,'es']] as const){
 test('lista compacta, opciones y filtros globales en '+width,async({page})=>{
  await page.setViewportSize({width,height:1000})
  await page.addInitScript(locale=>{
   sessionStorage.setItem('streamix.authSession',JSON.stringify({version:1,token:'compact-fixture',expiresAt:Date.now()+3600000}))
   localStorage.setItem('streamix.interfaceLocale',locale)
  },locale)
  const queries:string[]=[]
  const summary={total:24,byType:{video:7,audio:7,subtitle:8,other:2},byStatus:{pending:16,running:1,completed:4,analyzed:1,failed:2},preparation:{total:22,completed:3}}
  await page.route('**/task-image.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><rect width="160" height="100" fill="#0b2342"/><circle cx="80" cy="50" r="30" fill="#006bff"/><path d="m72 34 25 16-25 16z" fill="#00b8ff"/></svg>'}))
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
   const url=new URL(route.request().url())
   if(url.pathname==='/api/me')await route.fulfill({json:{id:42,email:'compact@example.test',roles:['ROLE_ADMIN'],createdAt:null,preferences:{interfaceLocale:locale,preferredAudioLocale:null,preferredSubtitleLocale:null,subtitlesEnabled:false}}})
   else if(url.pathname==='/api/admin/dashboard')await route.fulfill({json:{data:{totals:{users:1,titles:1,seasons:1,videos:6},distribution:[{ageRating:13,count:1}]}}})
   else if(url.pathname==='/api/admin/processing'){
    queries.push(url.search)
    const status=url.searchParams.get('status')??'all'
    const base={sourcePublicId:'source',videoPublicId:'video',filename:'video.mkv',createdAt:'2026-10-22T10:00:00Z',updatedAt:'2026-10-22T11:00:00Z',attempts:1,seriesId:73,image:'/task-image.svg'}
    const rows=[
     {...base,id:'job:running',title:'Corazón hospitalario',stage:'prepare_video',status:'running',active:true,workerSignal:'active',progress:{percent:68,phase:'processing',lastAdvanceAt:'2026-10-22T11:00:00Z',reportedAt:'2026-10-22T11:00:00Z'}},
     {...base,id:'job:pending',title:'Esto es una aldea',stage:'prepare_audio',status:'pending',active:true},
     {...base,id:'job:done',title:'Bienvenidos',stage:'prepare_video',status:'succeeded',active:false,progress:{percent:100,phase:null,lastAdvanceAt:null,reportedAt:null}},
     {...base,id:'source:analyzed',title:'Análisis de archivo',stage:'probe',status:'probed',active:false},
     {...base,id:'job:11111111-1111-4111-8111-111111111111',title:'El pacto de la aldea',stage:'prepare_subtitle',status:'failed',active:false,canRetry:true,errorCode:'media.process_failed'},
     {...base,id:'job:error2',title:'Otra pista',stage:'prepare_audio',status:'failed',active:false},
    ]
    const filtered=status==='all'?rows:rows.filter(row=>row.status===(status==='completed'?'succeeded':status==='analyzed'?'probed':status))
    const total=status==='all'?24:summary.byStatus[status as keyof typeof summary.byStatus]
    await route.fulfill({json:{data:filtered,summary,serverTime:'2026-10-22T11:00:05Z',pagination:{page:1,limit:20,total,pages:Math.ceil(total/20)}}})
   }else await route.fulfill({status:404,json:{}})
  })
  await page.goto('/admin')
  await expect(page.getByRole('listitem',{name:'Corazón hospitalario',exact:true}).locator('img')).toBeVisible()
  await expect(page.getByText(locale==='es'?'Creada':'Created',{exact:true})).toHaveCount(0)
  const options=page.getByRole('button',{name:(locale==='es'?'Opciones de tarea: ':'Job options: ')+'Corazón hospitalario',exact:true})
  await options.focus();await page.keyboard.press('Enter')
  await expect(page.getByRole('button',{name:locale==='es'?'Ver detalles':'View details',exact:true})).toBeVisible()
  await page.keyboard.press('Escape');await expect(options).toBeFocused()
  await options.click();await page.getByRole('button',{name:locale==='es'?'Ver detalles':'View details',exact:true}).click()
  await expect(page.getByText(locale==='es'?'Creada':'Created',{exact:true})).toHaveCount(1)
  await options.click();await page.getByRole('button',{name:locale==='es'?'Ocultar detalles':'Hide details',exact:true}).click()
  const summaryRegion=page.getByRole('region',{name:locale==='es'?'Cumplimiento de tareas':'Task completion'})
  await expect(summaryRegion.getByRole('img')).toHaveAccessibleName(locale==='es'?'3 de 22 completadas':'3 of 22 completed')
  await page.screenshot({path:'test-results/processing-compact-'+width+'.png',fullPage:true})
  await page.getByRole('button',{name:locale==='es'?'Con errores 2':'With errors 2',exact:true}).click()
  await expect(page.getByRole('link',{name:'Corazón hospitalario',exact:true})).toHaveCount(0)
  await expect(page.getByRole('listitem',{name:'El pacto de la aldea',exact:true})).toBeVisible()
  expect(queries.at(-1)).toContain('status=failed')
  await expect(page.getByRole('button',{name:locale==='es'?'Todas 24':'All 24',exact:true})).toBeVisible()
  await expect(summaryRegion.getByRole('img')).toHaveAccessibleName(locale==='es'?'3 de 22 completadas':'3 of 22 completed')
  await page.getByRole('button',{name:(locale==='es'?'Opciones de tarea: ':'Job options: ')+'El pacto de la aldea',exact:true}).click()
  await expect(page.getByRole('button',{name:locale==='es'?'Reintentar':'Retry',exact:true})).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 })
}
