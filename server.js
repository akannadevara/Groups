require('dotenv').config();
const express = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const nodemailer = require('nodemailer');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const fs = require('fs');
const cors = require('cors');

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const upload = multer({ dest: 'uploads/' });

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// Upload Excel → parse
app.post('/upload', upload.single('excel'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const filePath = req.file.path;
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

    if (data.length < 2) {
      fs.unlinkSync(filePath);
      return res.status(400).json({ error: 'Excel is empty' });
    }

    const rawHeaders = data[0] || [];
    const headers = rawHeaders.map(h => h ? h.toString().trim().toUpperCase().replace(/\s+/g, '_') : '');

    // ✅ Find name column
    let nameIndex = headers.findIndex(h =>
      h.includes('NAME') || h.includes('EMPLOYEE_NAME') || h.includes('EMP_NAME') ||
      h.includes('FULL_NAME') || h.includes('GOPI') || h.includes('KISHORE')
    );
    if (nameIndex === -1 && headers.length >= 2) nameIndex = 1;

    // ✅ Find email column - check multiple variations
    let emailIndex = headers.findIndex(h =>
      h === 'EMAIL' || h === 'E-MAIL' || h === 'EMAIL_ID' || 
      h === 'EMAIL_ADDRESS' || h.includes('MAIL')
    );

    // ✅ Find gender column
    let genderIndex = headers.findIndex(h =>
      h === 'GENDER' || h === 'SEX' || h.includes('GENDER') || h.includes('SEX')
    );

    console.log('\n📋 Excel Headers:', headers);
    console.log(`📧 Email column found at index: ${emailIndex} (${headers[emailIndex] || 'NOT FOUND'})`);
    console.log(`👤 Name column found at index: ${nameIndex} (${headers[nameIndex] || 'NOT FOUND'})`);
    console.log(`⚧ Gender column found at index: ${genderIndex} (${headers[genderIndex] || 'NOT FOUND'})\n`);

    // Helper function to detect gender from name
    function detectGenderFromName(name) {
      if (!name) return 'Mr/Ms';
      
      const nameLower = name.toLowerCase();
      
      // Common female name patterns and endings
      const femalePatterns = [
        'devi', 'kumari', 'lakshmi', 'priya', 'rani', 'vani', 'sri', 'shri',
        'swathi', 'pavani', 'eswari', 'kalyan', 'mani', 'santhoshi'
      ];
      
      // Common male indicators
      const malePatterns = [
        'kumar', 'kishore', 'roshan', 'gopi', 'afreed', 'ram', 'krishna',
        'mohan', 'rao', 'prasad', 'reddy', 'naidu', 'sunil', 'pavan'
      ];
      
      // Check female patterns
      for (const pattern of femalePatterns) {
        if (nameLower.includes(pattern)) {
          return 'Ms';
        }
      }
      
      // Check male patterns
      for (const pattern of malePatterns) {
        if (nameLower.includes(pattern)) {
          return 'Mr';
        }
      }
      
      // Default to Mr/Ms if uncertain
      return 'Mr/Ms';
    }

    const employees = data.slice(1).map((row, idx) => {
      let emp = {};
      headers.forEach((h, i) => { if (h) emp[h] = row[i] ?? ''; });

      emp.EMPLOYEE_NAME = (nameIndex !== -1 ? row[nameIndex] : '') || 'Unknown';
      emp.displayInitial = emp.EMPLOYEE_NAME.charAt(0).toUpperCase() || 'U';

      // ✅ Try to get email from the detected column
      if (emailIndex !== -1) {
        emp.EMAIL = row[emailIndex] || '';
      }

      // ✅ Also check if email exists in parsed object (case-insensitive)
      if (!emp.EMAIL) {
        const emailKey = Object.keys(emp).find(k => 
          k.toUpperCase().includes('EMAIL') || k.toUpperCase().includes('MAIL')
        );
        if (emailKey) emp.EMAIL = emp[emailKey];
      }

      // ✅ Get gender and set salutation
      let gender = '';
      if (genderIndex !== -1) {
        gender = (row[genderIndex] || '').toString().trim().toUpperCase();
      }

      // Determine salutation based on gender column or name
      if (gender === 'M' || gender === 'MALE') {
        emp.SALUTATION = 'Mr';
      } else if (gender === 'F' || gender === 'FEMALE') {
        emp.SALUTATION = 'Ms';
      } else {
        // Auto-detect from name if gender column not present or empty
        emp.SALUTATION = detectGenderFromName(emp.EMPLOYEE_NAME);
      }

      // ✅ Log employees without emails for debugging
      if (!emp.EMAIL || !emp.EMAIL.includes('@')) {
        console.log(`⚠️ Row ${idx + 2}: ${emp.EMPLOYEE_NAME} - No valid email`);
      } else {
        console.log(`✅ Row ${idx + 2}: ${emp.SALUTATION}. ${emp.EMPLOYEE_NAME} - ${emp.EMAIL}`);
      }

      return emp;
    });

    const employeesWithEmail = employees.filter(e => e.EMAIL && e.EMAIL.includes('@'));
    console.log(`\n✅ Total employees: ${employees.length}`);
    console.log(`📧 Employees with valid emails: ${employeesWithEmail.length}\n`);

    fs.unlinkSync(filePath);
    res.json({ employees });
  } catch (err) {
    console.error(err);
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: 'Failed to process Excel' });
  }
});

// Send single PDF email (client still sends base64 for simplicity)
app.post('/send-email-pdf', async (req, res) => {
  const { employee, pdfBase64, filename } = req.body;

  if (!employee?.EMAIL) return res.status(400).json({ error: 'No email found' });
  if (!pdfBase64) return res.status(400).json({ error: 'No PDF data' });

  try {
    const pdfBuffer = Buffer.from(pdfBase64, 'base64');

    await transporter.sendMail({
      from: `"Jhaishna HR" <${process.env.EMAIL_USER}>`,
      to: employee.EMAIL,
      subject: 'Compensation Details – Official Letter',
      html: `
        <p>Dear ${employee.EMPLOYEE_NAME || 'Employee'},</p>
        <p>Please find attached your official compensation letter.</p>
        <p>Regards,<br>HR Team<br>Jhaishna Technologies Pvt Ltd</p>
      `,
      attachments: [{
        filename: filename || 'Compensation_Letter.pdf',
        content: pdfBuffer,
        contentType: 'application/pdf'
      }]
    });

    res.json({ success: true, message: `PDF sent to ${employee.EMAIL}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to send PDF' });
  }
});

// NEW: Bulk send PDFs (server generates PDFs for all)
app.post('/send-all-pdf', async (req, res) => {
  const { employees } = req.body;

  if (!Array.isArray(employees) || employees.length === 0) {
    return res.status(400).json({ error: 'No employees provided' });
  }

  let successCount = 0;
  let failed = [];

  for (const emp of employees) {
    if (!emp?.EMAIL) {
      failed.push(emp?.EMPLOYEE_NAME || 'Unknown');
      continue;
    }

    try {
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage([595, 842]);
      const font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
      const boldFont = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);

      let y = 780;

      const draw = (text, size = 12, bold = false) => {
        page.drawText(text, {
          x: 50,
          y,
          size,
          font: bold ? boldFont : font,
          color: rgb(0, 0, 0),
          maxWidth: 500,
          lineHeight: 16
        });
        y -= size + 12;
      };

      draw(`Dear ${emp.EMPLOYEE_NAME || 'Employee'},`, 14, true);
      y -= 10;

      const monthlyCTC = emp.CTC || emp.MONTHLY_CTC || 'N/A';
      const yearlyCTC = emp.YEARLY_CTC || (monthlyCTC !== 'N/A' ? (parseFloat(monthlyCTC) * 12).toFixed(0) : 'N/A');

      draw(`Your monthly CTC is Rs. ${monthlyCTC}`);
      draw(`Your yearly CTC is Rs. ${yearlyCTC}`);
      draw(`Allowances: Rs. ${emp.OTHER_ALLOWANCE || 'N/A'}`);
      draw(`Performance Bonus: Rs. ${emp.PERFORMANCE_BONUS || 'N/A'}`);
      y -= 20;

      draw('Wishing you ALL the Best.');
      y -= 20;

      draw('P Jhankar', 12, true);
      draw('HR Manager');
      draw('Jhaishna Technologies Pvt Ltd');

      const pdfBytes = await pdfDoc.save();

      await transporter.sendMail({
        from: `"Jhaishna HR" <${process.env.EMAIL_USER}>`,
        to: emp.EMAIL,
        subject: 'Compensation Details – Official Letter',
        text: 'Please find attached your official compensation letter.',
        attachments: [{
          filename: `${(emp.EMPLOYEE_NAME || 'Employee').replace(/\s+/g, '_')}_Compensation_Letter.pdf`,
          content: Buffer.from(pdfBytes),
          contentType: 'application/pdf'
        }]
      });

      successCount++;
    } catch (err) {
      console.error(`❌ Failed for ${emp.EMAIL}:`, err.message);
      failed.push(emp.EMPLOYEE_NAME || emp.EMAIL);
    }
  }

  res.json({
    success: true,
    message: `${successCount} of ${employees.length} emails sent`,
    failedCount: failed.length,
    failed
  });
});


app.post('/send-email', async (req, res) => {
  const { employee, mailText, subject } = req.body;

  if (!employee?.EMAIL) {
    return res.status(400).json({ error: 'Email not found' });
  }

  try {
   await transporter.sendMail({
  from: `"Jhaishna HR" <${process.env.EMAIL_USER}>`,
  to: employee.EMAIL,
  replyTo: process.env.HR_REPLY_EMAIL || process.env.EMAIL_USER,
  subject: subject || 'Appraisal Offer Letter – Effective from January 1, 2026',
  text: mailText
});

    const salutation = employee.SALUTATION || 'Mr/Ms';
    res.json({ success: true, message: `Mail sent to ${salutation}. ${employee.EMPLOYEE_NAME} (${employee.EMAIL})` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Mail sending failed' });
  }
});

app.post('/send-all-mail', async (req, res) => {
  const { employees, subject } = req.body;

  let sent = 0;
  let failed = [];
  let noEmail = [];

  for (const emp of employees) {
    // ✅ Check if email exists and is valid
    const email = emp.EMAIL || emp.email || emp.Email;
    
    if (!email || email.trim() === '' || !email.includes('@')) {
      console.log(`⚠️ No valid email for: ${emp.EMPLOYEE_NAME}`);
      failed.push(emp.EMPLOYEE_NAME);
      noEmail.push(emp.EMPLOYEE_NAME);
      continue;
    }

    const monthlyCTC = emp.CTC || emp.MONTHLY_CTC || 'N/A';
    const yearlyCTC = emp.YEARLY_CTC || (monthlyCTC !== 'N/A' ? (parseFloat(monthlyCTC) * 12).toFixed(0) : 'N/A');

    // ✅ Use the salutation from employee data (Mr/Ms)
    const salutation = emp.SALUTATION || 'Mr/Ms';

const mailText = `
Dear ${salutation}. ${emp.EMPLOYEE_NAME},

We are pleased to inform you that, following your recent appraisal, your compensation has been revised effective from January 1, 2026.

Your revised Monthly Cost to Company (CTC) is Rs. ${monthlyCTC}, which includes:
- Other Allowances: Rs. ${emp.OTHER_ALLOWANCE || 'N/A'}
- Performance Bonus: Rs. ${emp.PERFORMANCE_BONUS || 'N/A'}

Accordingly, your revised Annual CTC amounts to Rs. ${yearlyCTC} per annum.

We appreciate your contributions to the organization and look forward to your continued success and growth with Jhaishna Technologies Pvt. Ltd.

Wishing you all the best.

Warm regards,

P. Jhankar
HR Manager
Jhaishna Technologies Pvt. Ltd.
`;

    try {
      await transporter.sendMail({
        from: `"Jhaishna HR" <${process.env.EMAIL_USER}>`,
        to: email.trim(),
        subject: subject || 'Appraisal Offer Letter – Effective from January 1, 2026',
        text: mailText
      });

      console.log(`✅ Email sent to ${email} (${salutation}. ${emp.EMPLOYEE_NAME})`);
      sent++;
    } catch (err) {
      console.error(`❌ Failed to send email to ${email}:`, err.message);
      failed.push(emp.EMPLOYEE_NAME);
    }
  }

  // ✅ Log summary
  console.log(`\n📊 Email Summary: ${sent} sent, ${failed.length} failed`);
  if (noEmail.length > 0) {
    console.log(`📧 Missing email addresses for: ${noEmail.join(', ')}`);
  }

  // ✅ Return detailed response
  res.json({
    success: true,
    message: `${sent} of ${employees.length} mails sent`,
    sent: sent,
    failed: failed,
    failedCount: failed.length,
    noEmailCount: noEmail.length
  });
});


app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});