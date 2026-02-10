// --- CONFIGURATION ---
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

// --- INITIAL MOCK DATA ---
const MOCK_PDF_BASE64 = "JVBERi0xLjcKCjEgMCBvYmogICUgZW50cnkgcG9pbnQKPDwKICAvVHlwZSAvQ2F0YWxvZwogIC9QYWdlcyAyIDAgUgo+PgplbmRvYmoKCjIgMCBvYmogICUgdGhlIHBhZ2VzCjw8CiAgL1R5cGUgL1BhZ2VzCiAgL01lZGlhQm94IFsgMCAwIDIwMCAyMDAgXQogIC9Db3VudCAxCiAgL0tpZHMgWyAzIDAgUiBdCj4+CmVuZG9iagoKMyAwIG9iaiAgJSBhIHBhZ2UKPDwKICAvVHlwZSAvUGFnZQogIC9QYXJlbnQgMiAwIFIKICAvUmVzb3VyY2VzIDw8CiAgICAvRm9udCA8PAogICAgICAvRjEgNCAwIFIKICAgID4+CiAgPj4KICAvQ29udGVudHMgNSAwIFIKPj4KZW5kb2JqCgo0IDAgb2JqICAlIGZvbnQKPDwKICAvVHlwZSAvRm9udAogIC9TdWJ0eXBlIC9UeXBlMQogIC9CYXNlRm9udCAvSGVsdmV0aWNhCj4+CmVuZG9iagoKNSAwIG9iaiAgJSBwYWdlIGNvbnRlbnQKPDwKICAvTGVuZ3RoIDQ0Cj4+CnN0cmVhbQpCVEQKL0YxIDI0IFRmCjEwMCA3MDAgVGQKKFRoaXMgaXMgYSBzYW1wbGUgUERGIGZpbGUuKSBUagpFVApZWm5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxMCAwMDAwMCBuIAowMDAwMDAwMDYwIDAwMDAwIG4gCjAwMDAwMDAxNTcgMDAwMDAgbiAKMDAwMDAwMDI2MiAwMDAwMCBuIAowMDAwMDAwMzQ1IDAwMDAwIG4gCnRyYWlsZXIKPDwKICAvU2l6ZSA2CiAgL1Jvb3QgMSAwIFIKPj4Kc3RhcnR4cmVmCjQ1NQolJUVPRgo=";

function getMockPdfBlobUrl() {
    const binaryString = window.atob(MOCK_PDF_BASE64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return URL.createObjectURL(new Blob([bytes], {type: "application/pdf"}));
}

// --- PERSISTENT DATA LOGIC ---
const INITIAL_DATA = [
    {
        id: 1, title: "Q3 Financial Report", s3Key: "Q3_Report.pdf", status: "pending", version: "1.0",
        blobUrl: getMockPdfBlobUrl(), rejectionReason: null, history: [{ action: "UPLOADED", desc: "Initial upload", actor: "System", time: "10/26/2023 09:00" }]
    }
];

let savedDocs = JSON.parse(localStorage.getItem('docuapprove_data')) || INITIAL_DATA;

const DB = {
    users: {
        'submitter': { pass: 'sub123', role: 'submitter' },
        'reviewer': { pass: 'rev123', role: 'reviewer' }
    },
    docs: savedDocs,
    save() {
        localStorage.setItem('docuapprove_data', JSON.stringify(this.docs));
    }
};

// --- AUTH LOGIC ---
const Auth = {
    currentUser: null, selectedRole: null,
    showLanding() {
        document.getElementById('authSection').style.display = 'flex';
        document.getElementById('dashboardApp').style.display = 'none';
        document.getElementById('landingView').classList.remove('hidden');
        document.getElementById('loginFormView').classList.add('hidden');
    },
    showLogin(role) {
        this.selectedRole = role;
        document.getElementById('landingView').classList.add('hidden');
        document.getElementById('loginFormView').classList.remove('hidden');
    },
    handleLogin(e) {
        e.preventDefault();
        const u = document.getElementById('username').value;
        const p = document.getElementById('password').value;
        const user = DB.users[u.toLowerCase()]; // Case-insensitive check
        
        if (user && user.pass === p && user.role === this.selectedRole) {
            // Set currentUser name as the entered username capitalised
            this.currentUser = { ...user, name: u.charAt(0).toUpperCase() + u.slice(1) };
            document.getElementById('authSection').style.display = 'none';
            document.getElementById('dashboardApp').style.display = 'flex';
            Dashboard.init();
        } else {
            document.getElementById('loginError').classList.remove('hidden');
        }
    },
    logout() { this.showLanding(); }
};

// --- DASHBOARD LOGIC ---
const Dashboard = {
    pdfDoc: null, pageNum: 1, currentDocId: null,
    
    init() {
        document.getElementById('navUserName').textContent = Auth.currentUser.name;
        document.getElementById('navUserRole').textContent = Auth.currentUser.role.toUpperCase();
        if(Auth.currentUser.role === 'submitter') {
            document.getElementById('submitterActions').classList.remove('hidden');
        } else {
            document.getElementById('submitterActions').classList.add('hidden');
        }
        this.render();
    },

    render() {
        const list = document.getElementById('documentList');
        list.innerHTML = '';
        const sP = document.getElementById('filterPending').checked;
        const sR = document.getElementById('filterRejected').checked;
        const sA = document.getElementById('filterApproved').checked;
        
        let count = 0;
        DB.docs.forEach(doc => {
            if ((doc.status === 'pending' && !sP) || (doc.status === 'rejected' && !sR) || (doc.status === 'approved' && !sA)) return;
            count++;

            let rejectionMarkup = "";
            if (doc.status === 'rejected' && doc.rejectionReason) {
                rejectionMarkup = `
                    <div class="rejection-info">
                        <p class="mb-1 text-danger small"><strong>Reason:</strong> ${doc.rejectionReason}</p>
                        ${Auth.currentUser.role === 'submitter' ? `
                            <button class="btn btn-sm btn-outline-danger w-100" onclick="Dashboard.triggerReupload(${doc.id})">
                                <i class="fa-solid fa-upload"></i> Re-upload PDF
                            </button>
                        ` : ''}
                    </div>
                `;
            }

            list.innerHTML += `
                <div class="doc-card">
                    <div class="d-flex justify-content-between align-items-start">
                        <h5 class="fw-bold">${doc.title}</h5>
                        <span class="badge status-${doc.status}">${doc.status}</span>
                    </div>
                    <p class="small text-muted mb-2">${doc.s3Key} (v${doc.version})</p>
                    ${rejectionMarkup}
                    <button class="btn btn-primary w-100 mt-2" onclick="Dashboard.viewDocument(${doc.id})">
                        ${Auth.currentUser.role === 'reviewer' ? 'View & Review' : 'View Document'}
                    </button>
                </div>`;
        });
        document.getElementById('docCount').textContent = count + " Documents";
        this.renderAuditLog();
    },

    openNewUploadModal() {
        document.getElementById('newDocTitle').value = '';
        document.getElementById('newDocFile').value = '';
        new bootstrap.Modal(document.getElementById('newUploadModal')).show();
    },

    submitNewUpload() {
        const title = document.getElementById('newDocTitle').value;
        const fileInput = document.getElementById('newDocFile');
        if(!title || fileInput.files.length === 0) return alert("Required fields missing");

        const file = fileInput.files[0];
        const newDoc = {
            id: Date.now(), title, s3Key: file.name, status: "pending", version: "1.0",
            blobUrl: URL.createObjectURL(file), rejectionReason: null,
            history: [{ action: "UPLOADED", desc: "User uploaded file", actor: Auth.currentUser.name, time: new Date().toLocaleString() }]
        };
        DB.docs.unshift(newDoc);
        DB.save();
        bootstrap.Modal.getInstance(document.getElementById('newUploadModal')).hide();
        this.render();
    },

    viewDocument(id) {
        this.currentDocId = id;
        const doc = DB.docs.find(d => d.id === id);
        document.getElementById('viewDocTitle').textContent = doc.title;
        document.getElementById('viewDocMeta').textContent = `v${doc.version} • ${doc.s3Key}`;
        
        const url = doc.blobUrl || getMockPdfBlobUrl();
        document.getElementById('viewDownloadBtn').href = url;
        document.getElementById('viewDownloadBtn').download = doc.s3Key;

        pdfjsLib.getDocument(url).promise.then(pdf => {
            this.pdfDoc = pdf;
            this.pageNum = 1;
            document.getElementById('page_count').textContent = pdf.numPages;
            this.renderPage(1);
        });

        const actions = document.getElementById('reviewerModalActions');
        (Auth.currentUser.role === 'reviewer' && doc.status === 'pending') ? actions.classList.remove('hidden') : actions.classList.add('hidden');
        new bootstrap.Modal(document.getElementById('viewDocModal')).show();
    },

    renderPage(num) {
        this.pdfDoc.getPage(num).then(page => {
            const canvas = document.getElementById('the-canvas');
            const viewport = page.getViewport({scale: 1.5});
            canvas.height = viewport.height; canvas.width = viewport.width;
            page.render({canvasContext: canvas.getContext('2d'), viewport: viewport});
            document.getElementById('page_num').textContent = num;
        });
    },

    prevPage() { if (this.pageNum > 1) this.renderPage(--this.pageNum); },
    nextPage() { if (this.pageNum < this.pdfDoc.numPages) this.renderPage(++this.pageNum); },

    approveFromPreview() {
        const doc = DB.docs.find(d => d.id === this.currentDocId);
        doc.status = 'approved';
        doc.rejectionReason = null;
        doc.history.push({ action: "APPROVED", desc: "Approved by reviewer", actor: Auth.currentUser.name, time: new Date().toLocaleString() });
        DB.save();
        bootstrap.Modal.getInstance(document.getElementById('viewDocModal')).hide();
        this.render();
    },

    rejectFromPreview() {
        bootstrap.Modal.getInstance(document.getElementById('viewDocModal')).hide();
        document.getElementById('rejectionText').value = "";
        new bootstrap.Modal(document.getElementById('rejectReasonModal')).show();
    },

    confirmRejection() {
        const reason = document.getElementById('rejectionText').value;
        if (!reason.trim()) return alert("Please enter a reason for rejection.");

        const doc = DB.docs.find(d => d.id === this.currentDocId);
        doc.status = 'rejected';
        doc.rejectionReason = reason;
        doc.history.push({ 
            action: "REJECTED", 
            desc: `Reason: ${reason}`, 
            actor: Auth.currentUser.name, 
            time: new Date().toLocaleString() 
        });

        DB.save();
        bootstrap.Modal.getInstance(document.getElementById('rejectReasonModal')).hide();
        this.render();
    },

    triggerReupload(id) {
        this.currentDocId = id;
        document.getElementById('reuploadFile').click();
    },

    handleReupload(event) {
        const file = event.target.files[0];
        if (!file) return;

        const doc = DB.docs.find(d => d.id === this.currentDocId);
        doc.status = 'pending';
        doc.s3Key = file.name;
        doc.version = (parseFloat(doc.version) + 0.1).toFixed(1);
        doc.blobUrl = URL.createObjectURL(file);
        doc.rejectionReason = null;

        doc.history.push({ 
            action: "RE-UPLOADED", 
            desc: `v${doc.version} uploaded`, 
            actor: Auth.currentUser.name, 
            time: new Date().toLocaleString() 
        });

        DB.save();
        this.render();
        alert("Document re-uploaded and sent for review.");
    },

    renderAuditLog() {
        const container = document.getElementById('auditLogContainer');
        container.innerHTML = '';
        DB.docs.forEach(doc => {
            doc.history.forEach(h => {
                container.innerHTML += `<div class="audit-item ${h.action.toLowerCase()}">
                    <strong>${doc.title}</strong><br>${h.action}: ${h.desc}<br><small>${h.actor} - ${h.time}</small>
                </div>`;
            });
        });
    }
};

document.addEventListener('DOMContentLoaded', () => Auth.showLanding());