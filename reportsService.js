/* ══════════════════════════════════════════════════════════════════
   SmartTime — reportsService.js
   ══════════════════════════════════════════════════════════════════
   Report generation + export, built on AnalyticsSvc's pure data
   functions. All three export formats are genuinely functional, no
   heavy libraries:

   - CSV:   real Blob download, standard technique.
   - Excel: real SpreadsheetML 2003 XML (plain text, valid .xls that
            Excel opens natively) — not a CSV renamed to .xls.
   - PDF:   a print-formatted HTML view + window.print() → "Save as
            PDF" in the browser's native print dialog. This is a real,
            working, zero-dependency PDF path (exactly how e.g. many
            invoice/reports flows work without a server); it is NOT a
            direct binary PDF generator, which would require a real
            library or server-side renderer.
   ══════════════════════════════════════════════════════════════════ */

const ReportsSvc=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));AnalyticsSvc.syncToSupabase(k,v);}
  function _uid(p='rpt'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}
  const REPORTS_KEY=AnalyticsSvc.AK.REPORTS;

  function _saveReportRecord(companyId,type,params){
    const reports=_get(REPORTS_KEY)||[];
    const rec={id:_uid(),companyId,type,params,generatedAt:new Date().toISOString()};
    reports.unshift(rec);
    _set(REPORTS_KEY,reports.slice(0,300));
    return rec;
  }
  function listReports(companyId){
    return (_get(REPORTS_KEY)||[]).filter(r=>r.companyId===companyId).slice(0,50);
  }

  // ══════════════════════════════════════════════════════════════
  // REPORT BUILDERS — each returns {title, columns[], rows[][]}
  // ══════════════════════════════════════════════════════════════
  function attendanceReport(companyId,startDate,endDate){
    const emps=AnalyticsSvc.allEmployees(companyId);
    const sessions=AnalyticsSvc.allSessions().filter(s=>s.status==='OUT'&&s.punchInTime.slice(0,10)>=startDate&&s.punchInTime.slice(0,10)<=endDate&&emps.some(e=>e.id===s.employeeId));
    const rows=sessions.sort((a,b)=>a.punchInTime.localeCompare(b.punchInTime)).map(s=>[
      s.employeeName,s.punchInTime.slice(0,10),
      new Date(s.punchInTime).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),
      s.punchOutTime?new Date(s.punchOutTime).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'—',
      AnalyticsSvc.fmtH(s.totalWorkedHours),s.stationId||'MANUAL',
    ]);
    return{title:`Attendance Report (${startDate} to ${endDate})`,columns:['Employee','Date','Punch In','Punch Out','Hours','Station'],rows};
  }

  function employeeHoursReport(companyId,startDate,endDate){
    const emps=AnalyticsSvc.allEmployees(companyId).filter(e=>e.status==='active');
    const rows=emps.map(e=>{
      const p=AnalyticsSvc.employeeProfile(e.id,startDate,endDate);
      return[e.name,e.department||'—',AnalyticsSvc.fmtH(p.totalHours),p.attendancePercentage+'%',p.punctualityScore+'%',p.lateArrivals,p.absences,AnalyticsSvc.fmtH(p.overtimeHours)];
    });
    return{title:`Employee Hours Report (${startDate} to ${endDate})`,columns:['Employee','Department','Total Hours','Attendance %','Punctuality %','Late Arrivals','Absences','Overtime'],rows};
  }

  function scheduleReport(companyId,startDate,endDate){
    const shifts=AnalyticsSvc.allShifts().filter(s=>s.date>=startDate&&s.date<=endDate&&AnalyticsSvc.allEmployees(companyId).some(e=>e.id===s.employeeId));
    const rows=shifts.sort((a,b)=>a.date.localeCompare(b.date)).map(s=>[
      s.employeeName,s.date,s.startTime,s.endTime,s.location||s.department||'—',s.status,
    ]);
    return{title:`Schedule Report (${startDate} to ${endDate})`,columns:['Employee','Date','Start','End','Location','Status'],rows};
  }

  function timeOffReport(companyId,startDate,endDate){
    const emps=AnalyticsSvc.allEmployees(companyId);
    const leave=AnalyticsSvc.allLeave().filter(l=>l.startDate<=endDate&&l.endDate>=startDate&&emps.some(e=>e.id===l.employeeId));
    const rows=leave.sort((a,b)=>a.startDate.localeCompare(b.startDate)).map(l=>[
      l.employeeName,l.type,l.startDate,l.endDate,l.status,l.managerComment||'—',
    ]);
    return{title:`Time-Off Report (${startDate} to ${endDate})`,columns:['Employee','Type','Start Date','End Date','Status','Manager Comment'],rows};
  }

  const BUILDERS={attendance:attendanceReport,hours:employeeHoursReport,schedule:scheduleReport,timeoff:timeOffReport};

  function build(type,companyId,startDate,endDate){
    const fn=BUILDERS[type];
    if(!fn)throw new Error('Unknown report type: '+type);
    const report=fn(companyId,startDate,endDate);
    _saveReportRecord(companyId,type,{startDate,endDate});
    return report;
  }

  // ══════════════════════════════════════════════════════════════
  // EXPORTS
  // ══════════════════════════════════════════════════════════════
  function _download(filename,content,mime){
    const blob=new Blob([content],{type:mime});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=filename;
    document.body.appendChild(a);a.click();document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  function _csvEscape(v){
    const s=String(v??'');
    return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  }

  function exportCSV(report){
    const lines=[report.columns.map(_csvEscape).join(',')];
    report.rows.forEach(r=>lines.push(r.map(_csvEscape).join(',')));
    _download(report.title.replace(/[^a-z0-9]+/gi,'_')+'.csv',lines.join('\r\n'),'text/csv;charset=utf-8');
  }

  function exportExcel(report){
    // SpreadsheetML 2003 — plain XML, valid .xls that Excel opens natively.
    // No external library required; this is a real spreadsheet file, not
    // a CSV wearing an .xls extension.
    const esc=(s)=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    let xml=`<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n<Styles><Style ss:ID="hdr"><Font ss:Bold="1"/><Interior ss:Color="#EFF6FF" ss:Pattern="Solid"/></Style></Styles>\n<Worksheet ss:Name="Report"><Table>\n`;
    xml+=`<Row>${report.columns.map(c=>`<Cell ss:StyleID="hdr"><Data ss:Type="String">${esc(c)}</Data></Cell>`).join('')}</Row>\n`;
    report.rows.forEach(r=>{xml+=`<Row>${r.map(v=>`<Cell><Data ss:Type="String">${esc(v)}</Data></Cell>`).join('')}</Row>\n`;});
    xml+=`</Table></Worksheet></Workbook>`;
    _download(report.title.replace(/[^a-z0-9]+/gi,'_')+'.xls',xml,'application/vnd.ms-excel');
  }

  function exportPDF(report){
    // Print-formatted view → native browser "Save as PDF" in the print
    // dialog. Zero dependencies, genuinely produces a PDF via the OS/
    // browser's own PDF printer — the standard no-library approach.
    const esc=(s)=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const win=window.open('','_blank');
    win.document.write(`<!DOCTYPE html><html><head><title>${esc(report.title)}</title>
      <style>
        body{font-family:Arial,sans-serif;padding:32px;color:#0F172A}
        h1{font-size:18px;margin-bottom:4px}
        .meta{font-size:11px;color:#64748B;margin-bottom:20px}
        table{width:100%;border-collapse:collapse;font-size:11px}
        th{background:#EFF6FF;color:#2563EB;text-align:left;padding:8px;border-bottom:2px solid #DBEAFE}
        td{padding:7px 8px;border-bottom:1px solid #E2E8F0}
        tr:nth-child(even) td{background:#F8FAFC}
        @media print{body{padding:0}}
      </style></head><body>
      <h1>SmartTime — ${esc(report.title)}</h1>
      <div class="meta">Generated ${new Date().toLocaleString()}</div>
      <table><thead><tr>${report.columns.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${report.rows.map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      </body></html>`);
    win.document.close();
    setTimeout(()=>win.print(),350); // let layout settle before invoking the print dialog
  }

  return{build,exportCSV,exportExcel,exportPDF,listReports,BUILDERS};
})();
