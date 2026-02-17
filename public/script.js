// public/script.js - Full updated version with success messages and date

const { jsPDF } = window.jspdf;

let allEmployees = [];
let currentEmployee = null;
let isEditing = false;
const defaultSubject =
  "Appraisal Offer Letter – Effective from January 1, 2026";

const defaultTemplate = `
<p class="letter-subject">
  Subject: APPRAISAL OFFER LETTER EFFECTIVE FROM 1ST JAN 2026.
</p>
<p>Dear Mr/Ms <strong>{EMPLOYEE_NAME}</strong>,</p>


<p>
  We are pleased to inform you that, following your recent appraisal, your
  compensation has been revised with effect from <strong>January 1, 2026</strong>.
</p>

<p>
  Your revised <strong>Monthly Cost to Company (CTC)</strong> is
  <strong>Rs. {MONTHLY_CTC}</strong>.<br>
  Your <strong>Annual CTC</strong> amounts to
  <strong>Rs. {YEARLY_CTC}</strong> per annum.
</p>

<p style="font-size:14px;">
  (This includes Rs. {ALLOWANCE} as allowances and a Performance Bonus of
  Rs. {PB})
</p>

<p>
  We appreciate your contributions and look forward to your continued success, growth and support with our organization.
</p>

<p>Wishing you all the best.</p>

<p>
  Warm regards,
</p>
`;


let currentContent = '';

// ✅ Function to get formatted date
function getFormattedDate() {
  // Manual date: 1st January 2026, Thursday
  const dayName = 'Saturday';
  const day = '7th';
  const month = 'February';
  const year = '2026';
  
  // Format: Thursday
  //         1st January 2026
  return `<div class="letter-date">
    <div>${dayName}</div>
    <div>${day} ${month} ${year}</div>
  </div>`;
}

// ✅ Custom Alert Function with better styling
function showMessage(message, type = 'success') {
  const alertDiv = document.createElement('div');
  alertDiv.className = `custom-alert ${type}`;
  alertDiv.innerHTML = `
    <div class="alert-content">
      <span class="alert-icon">${type === 'success' ? '✓' : type === 'error' ? '✗' : 'ℹ'}</span>
      <span class="alert-message">${message}</span>
    </div>
  `;
  
  document.body.appendChild(alertDiv);
  
  setTimeout(() => {
    alertDiv.classList.add('show');
  }, 10);
  
  setTimeout(() => {
    alertDiv.classList.remove('show');
    setTimeout(() => {
      alertDiv.remove();
    }, 300);
  }, 3000);
}

// ✅ Loading Spinner
function showLoading(message = 'Processing...') {
  const loader = document.createElement('div');
  loader.id = 'loadingOverlay';
  loader.innerHTML = `
    <div class="loading-content">
      <div class="spinner"></div>
      <p>${message}</p>
    </div>
  `;
  document.body.appendChild(loader);
}

function hideLoading() {
  const loader = document.getElementById('loadingOverlay');
  if (loader) {
    loader.remove();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document
    .getElementById('downloadAllBtn')
    .addEventListener('click', downloadAllPDFs);

  const dropArea = document.getElementById('dropArea');
  const fileInput = document.getElementById('fileInput');
  const chooseBtn = document.getElementById('chooseBtn');

  chooseBtn.onclick = () => fileInput.click();
  fileInput.onchange = handleFile;

  // Drag & drop support
  ['dragover', 'dragenter'].forEach(event => {
    dropArea.addEventListener(event, e => {
      e.preventDefault();
      dropArea.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(event => {
    dropArea.addEventListener(event, e => {
      e.preventDefault();
      dropArea.classList.remove('dragover');
    });
  });

  dropArea.addEventListener('drop', e => {
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.xlsx')) {
      handleFile({ target: { files: [file] } });
    }
  });

  // Modal close
  document.querySelector('.close').onclick = () => {
    document.getElementById('previewModal').style.display = 'none';
    stopEditing();
  };

  // Buttons
  document.getElementById('backBtn').onclick = goBack;
  const editBtn = document.getElementById('editBtn');
  if (editBtn) editBtn.onclick = toggleEdit;

  const sendSingleBtn = document.getElementById('sendSingle');
  if (sendSingleBtn) sendSingleBtn.onclick = sendSingleEmailWithPDF;

  document
    .getElementById('sendAllBtn')
    .addEventListener('click', sendAllEmails);

});

async function handleFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  // ✅ Show loading while uploading
  showLoading('Uploading Excel file...');

  const formData = new FormData();
  formData.append('excel', file);

  try {
    const res = await fetch('/upload', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();

    hideLoading();

    if (data.error) {
      showMessage(data.error, 'error');
      return;
    }

    allEmployees = data.employees;
    renderEmployees();

    // ✅ Hide the drop box
    document.getElementById('dropArea').style.display = 'none';
    document.getElementById('globalActions').style.display = 'block';

    // ✅ Show success message
    showMessage(`✓ Successfully uploaded! ${allEmployees.length} employees loaded.`, 'success');

  } catch (err) {
    hideLoading();
    showMessage('Failed to upload file', 'error');
    console.error(err);
  }
}

function goBack() {
  // close preview
  document.getElementById('previewModal').style.display = 'none';

  // stop edit mode if active
  stopEditing();

  // scroll back to employee cards
  document.getElementById('employeesGrid').scrollIntoView({
    behavior: 'smooth'
  });
}

function renderEmployees() {
  const grid = document.getElementById('employeesGrid');
  grid.innerHTML = '';

  allEmployees.forEach(emp => {
    const name = emp.EMPLOYEE_NAME || 'Unknown';
    const initial = emp.displayInitial || name.charAt(0).toUpperCase() || 'U';

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="initial">${initial}</div>
      <div>${name}</div>
    `;
    card.onclick = () => showPreview(emp);
    grid.appendChild(card);
  });
}

function showPreview(emp) {
  currentEmployee = emp;
  document.getElementById('letterPreview').innerHTML = getLetterHTML(emp);
  document.getElementById('previewModal').style.display = 'block';
}

function toggleEdit() {
  const preview = document.getElementById('letterPreview');
  isEditing = !isEditing;

  if (isEditing) {
    preview.contentEditable = 'true';
    preview.focus();
    document.getElementById('editBtn').textContent = 'Finish Editing';
  } else {
    stopEditing();
  }
}

function stopEditing() {
  const preview = document.getElementById('letterPreview');
  preview.contentEditable = 'false';
  currentContent = preview.innerHTML;
  document.getElementById('editBtn').textContent = 'Edit Letter';
}

async function sendSingleEmailWithPDF() {
  if (!currentEmployee?.EMAIL) {
    showMessage('No email found for this employee', 'error');
    return;
  }

  showLoading('Sending email...');

  const mailText = document.getElementById('letterPreview').innerText;

  try {
    const res = await fetch('/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({
  employee: currentEmployee,
  subject: defaultSubject,
  mailText
})

    });

    const result = await res.json();
    hideLoading();
    showMessage(result.message || 'Email sent successfully!', 'success');
  } catch (err) {
    hideLoading();
    showMessage('Failed to send email', 'error');
    console.error(err);
  }
}

async function downloadExactPDF() {
  const letter = document.getElementById('letterPreview');

  showLoading('Generating PDF...');

  // ✅ Small delay to ensure rendering
  await new Promise(resolve => setTimeout(resolve, 100));

  const canvas = await html2canvas(letter, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
    width: 794,
    height: 1123,
    windowWidth: 794,
    windowHeight: 1123,
    scrollX: 0,
    scrollY: 0,
    x: 0,
    y: 0
  });

  const imgData = canvas.toDataURL('image/png');

  const pdf = new jsPDF('p', 'pt', 'a4');

  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();

  pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);

  const name =
    (currentEmployee?.EMPLOYEE_NAME || 'Employee').replace(/\s+/g, '_');

  const pdfBlob = pdf.output('blob');
  const pdfUrl = URL.createObjectURL(pdfBlob);

  // ✅ Download the PDF
  const link = document.createElement('a');
  link.href = pdfUrl;
  link.download = `${name}_Compensation_Letter.pdf`;
  link.click();

  hideLoading();
  showMessage('PDF downloaded successfully!', 'success');

  // ✅ Open in new tab
  setTimeout(() => {
    window.open(pdfUrl, '_blank');
  }, 500);
}

async function sendAllEmails() {
  if (allEmployees.length === 0) {
    showMessage('No employees loaded', 'error');
    return;
  }

  if (!confirm(`Send personalized PDF letters to all ${allEmployees.length} employees?\n\nThis may take some time depending on the number of employees.`)) {
    return;
  }

  // ✅ Show loading with progress
  showLoading(`Sending emails to ${allEmployees.length} employees...`);

  try {
    const res = await fetch('/send-all-mail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
  employees: allEmployees,
  subject: defaultSubject
})

    });

    const data = await res.json();

    hideLoading();

    let message = `✓ Successfully sent emails to ${allEmployees.length - (data.failedCount || 0)} employees!`;

    if (data.failedCount > 0) {
      message = `⚠ Sent to ${allEmployees.length - data.failedCount} employees.\nFailed for ${data.failedCount}: ${data.failed.join(', ')}`;
      showMessage(message, 'warning');
    } else {
      showMessage(message, 'success');
    }

  } catch (err) {
    hideLoading();
    console.error(err);
    showMessage('Bulk send failed. Check console for details.', 'error');
  }
}

function waitForImages(element) {
  const images = element.querySelectorAll('img');
  return Promise.all(
    [...images].map(img => {
      if (img.complete) return Promise.resolve();
      return new Promise(resolve => {
        img.onload = img.onerror = resolve;
      });
    })
  );
}

function getLetterHTML(emp) {
  // Calculate monthly and yearly CTC
  const monthlyCTC = emp.CTC || emp.MONTHLY_CTC || 'N/A';
  const yearlyCTC = emp.YEARLY_CTC || (monthlyCTC !== 'N/A' ? (parseFloat(monthlyCTC) * 12).toFixed(0) : 'N/A');
  
  const body = defaultTemplate
    .replace('{EMPLOYEE_NAME}', emp.EMPLOYEE_NAME || 'Employee')
    .replace('{MONTHLY_CTC}', monthlyCTC)
    .replace('{YEARLY_CTC}', yearlyCTC)
    .replace('{ALLOWANCE}', emp.OTHER_ALLOWANCE || 'N/A')
    .replace('{PB}', emp.PERFORMANCE_BONUS || 'N/A');

  return `
    <div class="letter">
      
      <!-- HEADER -->
      <div class="letter-header">
        ${getFormattedDate()}
        <img src="./images/logo.png" class="letter-logo">
        <h1>JHAISHNA</h1>
      </div>

      <!-- BODY -->
      <div class="letter-body">
        ${body}

        <!-- SIGNATURE -->
        <div class="signature-block">
          <img src="./images/signature.png" class="signature-img" alt="P Jhankar Signature">
          <div>HR Manager</div>
          <div>Jhaishna Technologies Pvt Ltd</div>
        </div>
      </div>

      <!-- FOOTER -->
      <div class="letter-footer">
        <div class="footer-line">
          <span class="footer-black">Address:</span>
        </div>

        <div class="footer-line">
          <span class="footer-red">Jhaishna Limited</span>, Unit A, 16/F, DAN 6,
          2–6 Fui Yiu Kok Street, Tsuen Wan, NT, Hong Kong
        </div>

        <div class="footer-line">
          <span class="footer-red">Jhaishna Technologies Pvt Ltd</span>, 40-5/3-9,
          Tikkil Road, Syam Nagar, Vijayawada – 520010, AP, India
        </div>

        <div class="footer-line">
          Website:
          <span class="footer-blue">www.jhaishna.com</span> |
          Email:
          <span class="footer-blue">info@jhaishna.com</span>
        </div>
      </div>

    </div>
  `;
}

async function downloadAllPDFs() {
  if (allEmployees.length === 0) {
    showMessage('No employees loaded', 'error');
    return;
  }

  if (!confirm(`Download PDFs for all ${allEmployees.length} employees?\n\nThis may take some time.`)) {
    return;
  }

  // ✅ Show loading
  showLoading(`Generating ${allEmployees.length} PDFs...`);

  const link = document.createElement('a');
  document.body.appendChild(link);

  try {
    const zip = new JSZip();

    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.top = '-10000px';
    container.style.left = '-10000px';
    container.style.width = '794px';
    container.style.height = '1123px';
    container.style.background = '#fff';
    container.style.overflow = 'visible';

    document.body.appendChild(container);

    for (let i = 0; i < allEmployees.length; i++) {
      const emp = allEmployees[i];
      
      // ✅ Update loading message with progress
      const loader = document.getElementById('loadingOverlay');
      if (loader) {
        loader.querySelector('p').textContent = `Generating PDF ${i + 1} of ${allEmployees.length}...`;
      }

      container.innerHTML = getLetterHTML(emp);
      const letter = container.querySelector('.letter');

      await waitForImages(letter);
      letter.getBoundingClientRect();
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = await html2canvas(letter, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        width: 794,
        height: 1123,
        windowWidth: 794,
        windowHeight: 1123,
        scrollX: 0,
        scrollY: 0,
        x: 0,
        y: 0
      });

      const pdf = new jsPDF('p', 'pt', 'a4');
      const w = pdf.internal.pageSize.getWidth();
      const h = pdf.internal.pageSize.getHeight();

      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, w, h);

      const fileName =
        (emp.EMPLOYEE_NAME || 'Employee').replace(/\s+/g, '_') +
        '_Compensation_Letter.pdf';

      zip.file(fileName, pdf.output('blob'));
    }

    container.remove();

    // ✅ Update loading message
    const loader = document.getElementById('loadingOverlay');
    if (loader) {
      loader.querySelector('p').textContent = 'Creating ZIP file...';
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const zipUrl = URL.createObjectURL(zipBlob);

    link.href = zipUrl;
    link.download = 'All_Compensation_Letters.zip';
    link.click();

    hideLoading();
    showMessage(`✓ Successfully downloaded ${allEmployees.length} PDFs!`, 'success');

    // ✅ Open the downloaded zip folder location (Chrome will show download bar)
    setTimeout(() => {
      URL.revokeObjectURL(zipUrl);
    }, 1000);

  } catch (err) {
    hideLoading();
    console.error(err);
    showMessage('Download failed. Check console.', 'error');
  } finally {
    link.remove();
  }
}