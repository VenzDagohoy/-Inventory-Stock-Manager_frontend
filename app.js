const API_URL = "https://inventory-stock-manager-backend.onrender.com";
const AI_API_URL = "https://inventory-stock-manager-ai.onrender.com/api/chat";

const token = localStorage.getItem("accessToken");
if (!token) {
    window.location.href = "./login.html";
}

// Helper to extract user payload (userId, role, name) from the session token
function getUserPayloadFromToken() {
    if (!token) return null;
    try {
        return JSON.parse(atob(token.split(".")[1]));
    } catch (e) {
        console.error("Failed to parse token payload:", e);
        return null;
    }
}

function escapeHtml(value) {
    const div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML;
}

const currentUser = getUserPayloadFromToken();
const currentRole = currentUser?.role || "owner";

// Configure UI visibility based on Role (Owner vs Watcher)
const roleBadge = document.getElementById("role-badge");
if (roleBadge) {
    roleBadge.textContent = currentRole === "owner" ? "Store Owner (Admin)" : "Store Watcher";
    roleBadge.className = currentRole === "owner" ? "owner-badge" : "watcher-badge";
}

if (currentRole === "watcher") {
    document.getElementById("add-product-card")?.classList.add("hidden");
    document.getElementById("manage-watchers-card")?.classList.add("hidden");
    document.getElementById("end-of-day-card")?.classList.add("hidden");
    document.getElementById("tab-history")?.classList.add("hidden");

    // Make the dashboard grid full-width for watchers
    document.getElementById("main-layout-grid")?.classList.add("watcher-layout");
}

// Both Store Owner and Store Watcher can access Utang Listahan
document.getElementById("tab-utang")?.classList.remove("hidden");

const logoutBtn = document.getElementById("logout-btn");
if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
        localStorage.removeItem("accessToken");
        window.location.href = "./login.html";
    });
}

function handleUnauthorized(response) {
    if (response.status === 401) {
        localStorage.removeItem("accessToken");
        window.location.href = "./login.html";
        return true;
    }
    return false;
}

// Navigation Logic
window.switchTab = function(tabName) {
    if (currentRole === "watcher" && tabName === "history") return;

    document.getElementById("dashboard-view")?.classList.add("hidden");
    document.getElementById("utang-view")?.classList.add("hidden");
    document.getElementById("history-view")?.classList.add("hidden");

    document.getElementById("tab-dashboard")?.classList.remove("active");
    document.getElementById("tab-utang")?.classList.remove("active");
    document.getElementById("tab-history")?.classList.remove("active");

    document.getElementById(`${tabName}-view`)?.classList.remove("hidden");
    document.getElementById(`tab-${tabName}`)?.classList.add("active");

    if (tabName === "history") {
        fetchHistory();
    } else if (tabName === "utang") {
        fetchUtang();
    } else {
        fetchProducts();
    }
};

// View variables
const productForm = document.getElementById("product-form");
const productList = document.getElementById("product-list");
const productTable = document.getElementById("product-table");
const loadingDiv = document.getElementById("loading");
const formMessage = document.getElementById("form-message");
const editCard = document.getElementById("edit-card");
const editForm = document.getElementById("edit-form");

// Dashboard function
async function fetchProducts() {
    const searchInput = document.getElementById("searchInput");
    if (searchInput) searchInput.value = "";

    try {
        const response = await fetch(`${API_URL}/products`, {
            headers: { "Authorization": `Bearer ${token}` }
        });

        if (handleUnauthorized(response)) return;
        if (!response.ok) throw new Error("Server error");

        const data = await response.json();
        renderTable(data.products);
    } catch (error) {
        if (loadingDiv) {
            loadingDiv.style.display = "block";
            loadingDiv.textContent = "Failed to load products.";
        }
    }
}

// Search by id and name
window.performSearch = async function() {
    const query = document.getElementById("searchInput").value.trim();
    if (!query) return;

    const isId = /^\d+$/.test(query);

    if (isId) {
        try {
            const idResponse = await fetch(`${API_URL}/products/${query}`, {
                headers: { "Authorization": `Bearer ${token}` }
            });

            if (handleUnauthorized(idResponse)) return;

            if (idResponse.ok) {
                const data = await idResponse.json();
                renderTable([data.product]);
                return;
            }
        } catch (error) {
            console.error("Error searching by ID:", error);
        }
    }

    try {
        const nameResponse = await fetch(`${API_URL}/products?name=${encodeURIComponent(query)}`, {
            headers: { "Authorization": `Bearer ${token}` }
        });

        if (handleUnauthorized(nameResponse)) return;

        const data = await nameResponse.json();
        renderTable(data.products);
    } catch (error) {
        console.error("Error searching by Name:", error);
    }
};

function renderTable(products) {
    if (loadingDiv) loadingDiv.style.display = "none";
    if (productTable) productTable.style.display = "table";
    if (!productList) return;
    productList.innerHTML = "";

    let overallSold = 0;
    let overallEarnings = 0;

    if (!products || products.length === 0) {
        productList.innerHTML = `<tr><td colspan="6" class="text-center">No products found.</td></tr>`;
        document.getElementById("overall-sold").textContent = 0;
        document.getElementById("overall-earnings").textContent = "Php 0.00";
        return;
    }

    products.forEach(product => {
        const soldAmount = product.sold || 0;
        const productEarnings = product.price * soldAmount;

        overallSold += soldAmount;
        overallEarnings += productEarnings;

        const row = document.createElement("tr");
        const sellDisabled = product.stock <= 0 ? "disabled" : "";
        const stockClass = product.stock <= 0 ? "out-of-stock" : "in-stock";
        const safeNameJs = JSON.stringify(String(product.name));

        const ownerActionButtons = currentRole === "owner" ? `
            <button class="btn-edit-product action-btn" onclick='openEditForm(${product.id}, ${safeNameJs}, ${Number(product.price)}, ${Number(product.stock)})'>Edit</button>
            <button class="btn-delete-product action-btn" onclick="deleteProduct(${product.id})">Del</button>
        ` : "";

        row.innerHTML = `
            <td>
                <div class="product-name">${escapeHtml(product.name)}</div>
                <div class="product-id">ID: #${product.id}</div>
            </td>
            <td style="white-space: nowrap;"><strong>Php ${Number(product.price).toFixed(2)}</strong></td>
            <td><span class="badge ${stockClass}">${product.stock}</span></td>
            <td><strong>${soldAmount}</strong></td>
            <td class="text-success font-weight-bold" style="white-space: nowrap;">Php ${productEarnings.toFixed(2)}</td>
            <td class="text-right" style="white-space: nowrap;">
                <button class="btn-sell-product action-btn" ${sellDisabled} onclick="sellProduct(${product.id})">Sell</button>
                ${ownerActionButtons}
            </td>
        `;
        productList.appendChild(row);
    });

    document.getElementById("overall-sold").textContent = overallSold;
    document.getElementById("overall-earnings").textContent = "Php " + overallEarnings.toFixed(2);
}

// Shared Utang Listahan Functions (Owner & Watcher)
const utangForm = document.getElementById("utang-form");
const utangList = document.getElementById("utang-list");
const utangTable = document.getElementById("utang-table");
const utangLoading = document.getElementById("utang-loading");
const utangMessage = document.getElementById("utang-message");

function setUtangMessage(text, type = "success") {
    if (!utangMessage) return;
    utangMessage.textContent = text;
    utangMessage.className = type ? `message ${type}` : "message";
}

async function fetchUtang() {
    if (!utangList) return;
    if (utangLoading) {
        utangLoading.style.display = "block";
        utangLoading.textContent = "Loading utang records...";
    }

    try {
        const response = await fetch(`${API_URL}/utang`, {
            headers: { "Authorization": `Bearer ${token}` }
        });

        if (handleUnauthorized(response)) return;
        if (!response.ok) throw new Error("Failed to load utang list");

        const data = await response.json();
        renderUtangTable(data.utang || []);
    } catch (error) {
        console.error("Error fetching utang list:", error);
        if (utangLoading) {
            utangLoading.style.display = "block";
            utangLoading.textContent = "Failed to load utang records.";
        }
    }
}

function renderUtangTable(records) {
    if (utangLoading) utangLoading.style.display = "none";
    if (utangTable) utangTable.style.display = "table";
    if (!utangList) return;
    utangList.innerHTML = "";

    let activeAccounts = 0;
    let totalUncollected = 0;

    if (!records || records.length === 0) {
        utangList.innerHTML = `<tr><td colspan="8" class="text-center">No utang records yet.</td></tr>`;
        document.getElementById("utang-active-count").textContent = 0;
        document.getElementById("utang-total-balance").textContent = "Php 0.00";
        return;
    }

    records.forEach(rec => {
        const totalAmount = Number(rec.total_amount || 0);
        const amountPaid = Number(rec.amount_paid || 0);
        const balance = Math.max(0, totalAmount - amountPaid);
        const status = rec.status || "unpaid";
        const isSettled = status === "paid" || balance <= 0.0001;

        if (!isSettled) {
            activeAccounts += 1;
            totalUncollected += balance;
        }

        const badgeClass = isSettled ? "in-stock" : "out-of-stock";
        const payButton = !isSettled
            ? `<button class="btn-sell-product action-btn" onclick="payUtang(${rec.id}, ${balance.toFixed(2)})">Pay</button>`
            : "";
        const deleteButton = currentRole === "owner"
            ? `<button class="btn-delete-product action-btn" onclick="deleteUtang(${rec.id})">Del</button>`
            : "";

        const row = document.createElement("tr");
        row.innerHTML = `
            <td><div class="product-name" style="font-size: 15px;">${escapeHtml(rec.customer_name)}</div></td>
            <td>${escapeHtml(rec.items_summary)}</td>
            <td style="white-space: nowrap;"><strong>Php ${totalAmount.toFixed(2)}</strong></td>
            <td style="white-space: nowrap;">Php ${amountPaid.toFixed(2)}</td>
            <td class="${isSettled ? "text-success" : "error"} font-weight-bold" style="white-space: nowrap;">Php ${balance.toFixed(2)}</td>
            <td style="white-space: nowrap;"><span class="badge ${badgeClass}">${escapeHtml(status.toUpperCase())}</span></td>
            <td><span class="product-id">${escapeHtml(rec.recorded_by || "-")}</span></td>
            <td class="text-right" style="white-space: nowrap;">
                ${isSettled ? `<span class="text-success font-weight-bold" style="margin-right: 6px;">Settled</span>` : ""}
                ${payButton}
                ${deleteButton}
            </td>
        `;
        utangList.appendChild(row);
    });

    document.getElementById("utang-active-count").textContent = activeAccounts;
    document.getElementById("utang-total-balance").textContent = "Php " + totalUncollected.toFixed(2);
}

if (utangForm) {
    utangForm.addEventListener("input", () => {
        setUtangMessage("", "");
    });

    utangForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const customer_name = document.getElementById("utang-customer").value.trim();
        const items_summary = document.getElementById("utang-items").value.trim();
        const total_amount = Number(document.getElementById("utang-amount").value);

        try {
            const response = await fetch(`${API_URL}/utang`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ customer_name, items_summary, total_amount })
            });

            if (handleUnauthorized(response)) return;
            const result = await response.json();

            if (!response.ok) {
                setUtangMessage(result.message || "Failed to save utang entry.", "error");
                return;
            }

            setUtangMessage("Utang entry recorded!", "success");
            utangForm.reset();
            fetchUtang();
        } catch (error) {
            console.error("Error adding utang:", error);
            setUtangMessage("Server error occurred while saving utang.", "error");
        }
    });
}

window.payUtang = async function(id, remainingBalance) {
    const raw = prompt(
        `Enter payment amount (Remaining Balance: Php ${Number(remainingBalance).toFixed(2)}):`,
        Number(remainingBalance).toFixed(2)
    );
    if (raw === null) return;

    const amount = Number(raw);
    if (isNaN(amount) || amount <= 0) {
        setUtangMessage("Please enter a valid payment amount greater than 0.", "error");
        return;
    }

    try {
        const response = await fetch(`${API_URL}/utang/${id}/pay`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({ amount })
        });

        if (handleUnauthorized(response)) return;
        const result = await response.json();

        if (!response.ok) {
            setUtangMessage(result.message || "Failed to record payment.", "error");
            return;
        }

        setUtangMessage("Payment recorded!", "success");
        fetchUtang();
    } catch (error) {
        console.error("Error recording utang payment:", error);
        setUtangMessage("Server error occurred while recording payment.", "error");
    }
};

window.deleteUtang = async function(id) {
    if (currentRole !== "owner") return;
    if (!confirm("Delete this utang record?")) return;

    try {
        const response = await fetch(`${API_URL}/utang/${id}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${token}` }
        });

        if (handleUnauthorized(response)) return;
        if (response.ok) {
            setUtangMessage("Utang record deleted.", "success");
            fetchUtang();
        }
    } catch (error) {
        console.error("Error deleting utang record:", error);
    }
};

// Reset daily logic (Owner Only)
const resetDailyBtn = document.getElementById("reset-daily-btn");
if (resetDailyBtn && currentRole === "owner") {
    resetDailyBtn.addEventListener("click", async () => {
        if (!confirm("Are you sure? This will save your current totals to History and reset today's sold numbers back to 0.")) return;

        try {
            const response = await fetch(`${API_URL}/products/reset-daily`, {
                method: "POST",
                headers: { "Authorization": `Bearer ${token}` }
            });

            if (handleUnauthorized(response)) return;

            const result = await response.json();
            alert(result.message);

            if (response.ok) {
                fetchProducts();
            }
        } catch (error) {
            alert("Failed to reset daily stats.");
        }
    });
}

// Create product form (Owner Only)
if (productForm && currentRole === "owner") {
    productForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("name").value;
        const price = Number(document.getElementById("price").value);
        const stock = Number(document.getElementById("stock").value);

        try {
            const response = await fetch(`${API_URL}/products`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
                body: JSON.stringify({ name, price, stock })
            });

            if (handleUnauthorized(response)) return;
            const result = await response.json();

            if (!response.ok) {
                formMessage.textContent = result.message;
                formMessage.className = "message error";
                return;
            }

            formMessage.textContent = "Product added successfully!";
            formMessage.className = "message success";
            productForm.reset();
            fetchProducts();
        } catch (error) {
            formMessage.textContent = "Server error occurred.";
            formMessage.className = "message error";
        }
    });
}

// Manage User Accounts - Watcher Creation & Listing (Owner Only)
const watcherForm = document.getElementById("watcher-form");
const watcherMessage = document.getElementById("watcher-message");
const watcherList = document.getElementById("watcher-list");
const watcherDropdown = document.getElementById("watcher-dropdown");

async function fetchWatchers() {
    if (currentRole !== "owner" || !watcherList) return;
    try {
        const response = await fetch(`${API_URL}/auth/watchers`, {
            headers: { "Authorization": `Bearer ${token}` }
        });
        if (!response.ok) return;
        const data = await response.json();

        if (!data.watchers || data.watchers.length === 0) {
            watcherList.innerHTML = `<p style="font-size: 13px; color: var(--text-muted);">No Store Watchers created yet.</p>`;
            return;
        }

        watcherList.innerHTML = data.watchers.map(w => `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border); font-size: 13.6px;">
                <div>
                    <strong>${escapeHtml(w.name)}</strong><br>
                    <span style="color: var(--text-muted); font-size: 12px;">${escapeHtml(w.email)}</span>
                </div>
                <button class="btn-delete-product action-btn" onclick="deleteWatcherAccount(${w.id})">Remove</button>
            </div>
        `).join("");
    } catch (e) {
        console.error("Failed to load watchers:", e);
    }
}

window.deleteWatcherAccount = async function(watcherId) {
    if (!confirm("Remove this Store Watcher's access?")) return;
    try {
        const response = await fetch(`${API_URL}/auth/watchers/${watcherId}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${token}` }
        });
        if (response.ok) fetchWatchers();
    } catch (e) {
        console.error("Error deleting watcher:", e);
    }
};

if (watcherForm && currentRole === "owner") {
    watcherForm.addEventListener("input", () => {
        watcherMessage.textContent = "";
        watcherMessage.className = "message";
    });

    watcherForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("watcher-name").value;
        const email = document.getElementById("watcher-email").value;
        const password = document.getElementById("watcher-password").value;

        try {
            const response = await fetch(`${API_URL}/auth/watchers`, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
                body: JSON.stringify({ name, email, password })
            });
            const result = await response.json();

            if (!response.ok) {
                watcherMessage.textContent = result.message || "Failed to create watcher.";
                watcherMessage.className = "message error";
                return;
            }

            watcherMessage.textContent = "Watcher account created!";
            watcherMessage.className = "message success";
            watcherForm.reset();

            if (watcherDropdown) watcherDropdown.open = false;

            fetchWatchers();

            setTimeout(() => {
                watcherMessage.textContent = "";
                watcherMessage.className = "message";
            }, 3000);
        } catch (error) {
            watcherMessage.textContent = "Server error occurred.";
            watcherMessage.className = "message error";
        }
    });
}

window.sellProduct = async function(id) {
    try {
        const response = await fetch(`${API_URL}/products/${id}/sell`, {
            method: "PATCH",
            headers: { "Authorization": `Bearer ${token}` }
        });

        if (handleUnauthorized(response)) return;

        if (response.ok) {
            const searchVal = document.getElementById("searchInput")?.value;
            if (searchVal) performSearch();
            else fetchProducts();
        } else {
            const data = await response.json();
            alert(data.message || "Failed to sell product.");
        }
    } catch (error) {
        console.error("Error selling product:", error);
    }
};

window.openEditForm = function(id, name, price, stock) {
    if (currentRole !== "owner") return;
    editCard.classList.remove("hidden");
    document.getElementById("edit-id").value = id;
    document.getElementById("edit-name").value = name;
    document.getElementById("edit-price").value = price;
    document.getElementById("edit-stock").value = stock;
    window.scrollTo({ top: 0, behavior: "smooth" });
};

window.cancelEdit = function() {
    editCard.classList.add("hidden");
    editForm.reset();
};

if (editForm && currentRole === "owner") {
    editForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const id = document.getElementById("edit-id").value;
        const name = document.getElementById("edit-name").value;
        const price = Number(document.getElementById("edit-price").value);
        const stock = Number(document.getElementById("edit-stock").value);

        try {
            const response = await fetch(`${API_URL}/products/${id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
                body: JSON.stringify({ name, price, stock })
            });
            if (handleUnauthorized(response)) return;
            const result = await response.json();
            if (!response.ok) {
                alert(result.message);
                return;
            }
            cancelEdit();
            fetchProducts();
        } catch (error) {
            console.error("Error updating product:", error);
        }
    });
}

window.deleteProduct = async function(id) {
    if (currentRole !== "owner") return;
    if (!confirm("Are you sure you want to delete this product?")) return;
    try {
        const response = await fetch(`${API_URL}/products/${id}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${token}` }
        });
        if (handleUnauthorized(response)) return;
        if (response.ok) fetchProducts();
    } catch (error) {
        console.error("Error deleting product:", error);
    }
};

// History function (Owner Only)
async function fetchHistory() {
    const historyList = document.getElementById("history-list");
    historyList.innerHTML = `<tr><td colspan="5" class="text-center">Loading history...</td></tr>`;

    try {
        const response = await fetch(`${API_URL}/history`, {
            headers: { "Authorization": `Bearer ${token}` }
        });

        if (handleUnauthorized(response)) return;
        if (!response.ok) throw new Error("Failed to fetch history");

        const data = await response.json();

        if (!data.history || data.history.length === 0) {
            historyList.innerHTML = `<tr><td colspan="5" class="text-center">No history records found.</td></tr>`;
            return;
        }

        historyList.innerHTML = "";

        data.history.forEach(record => {
            const dateObj = new Date(record.record_date);
            const timeObj = new Date(record.created_at);

            let detailsList = "<details style='cursor: pointer; max-width: 400px;'>";
            detailsList += `<summary style='font-weight: 600; color: var(--secondary); outline: none;'>View ${record.total_sold} items breakdown</summary>`;
            detailsList += "<div style='display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; background-color: var(--background); padding: 12px; border-radius: 6px; border: 1px solid var(--border);'>";

            if (record.items_sold_details) {
                const items = JSON.parse(record.items_sold_details);
                items.forEach(item => {
                    detailsList += `
                        <div style="background-color: var(--surface); border: 1px solid var(--border); padding: 6px 10px; border-radius: 6px; font-size: 12.8px; display: inline-flex; align-items: center; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
                            <strong style="color: var(--secondary); margin-right: 6px;">${item.sold}x</strong> 
                            <span style="font-weight: 600; color: var(--text-main); margin-right: 6px;">${escapeHtml(item.name)}</span> 
                            <span style="color: var(--text-muted);">@ Php ${Number(item.price).toFixed(2)}</span>
                        </div>`;
                });
            } else {
                detailsList += "<span style='color: var(--text-muted); font-style: italic;'>No details available (Old record)</span>";
            }
            detailsList += "</div></details>";

            const row = document.createElement("tr");
            row.innerHTML = `
                <td style="white-space: nowrap;"><strong>${dateObj.toLocaleDateString()}</strong></td>
                <td style="white-space: nowrap;">${record.total_sold} items</td>
                <td>${detailsList}</td>
                <td class="text-success font-weight-bold" style="white-space: nowrap;">Php ${Number(record.total_earnings).toFixed(2)}</td>
                <td style="white-space: nowrap;"><span class="product-id">${timeObj.toLocaleTimeString()}</span></td>
            `;
            historyList.appendChild(row);
        });
    } catch (error) {
        historyList.innerHTML = `<tr><td colspan="5" class="text-center error">Error loading history</td></tr>`;
    }
}

// Initial boot
fetchProducts();
if (currentRole === "owner") {
    fetchWatchers();
}

// AI Chatbot UI Integration (User-Scoped & Role-Scoped)
const chatbotToggleBtn = document.getElementById("chatbot-toggle");
const chatbotWindow = document.getElementById("chatbot-window");
const chatbotCloseBtn = document.getElementById("chatbot-close");
const chatbotForm = document.getElementById("chatbot-form");
const chatbotInput = document.getElementById("chatbot-input");
const chatbotMessages = document.getElementById("chatbot-messages");

chatbotToggleBtn.addEventListener("click", () => {
    chatbotWindow.classList.remove("hidden");
    chatbotToggleBtn.classList.add("hidden");
    chatbotInput.focus();
});

chatbotCloseBtn.addEventListener("click", () => {
    chatbotWindow.classList.add("hidden");
    chatbotToggleBtn.classList.remove("hidden");
});

function formatAiMessage(text) {
    let formatted = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    formatted = formatted.replace(/\* /g, '<br>• ');
    formatted = formatted.replace(/\n/g, '<br>');

    return formatted;
}

function appendMessage(text, sender) {
    const msgDiv = document.createElement("div");
    msgDiv.classList.add("message");
    msgDiv.classList.add(sender === "user" ? "user-message" : "ai-message");

    if (sender === "ai") {
        msgDiv.innerHTML = formatAiMessage(text);
    } else {
        msgDiv.textContent = text;
    }

    chatbotMessages.appendChild(msgDiv);
    chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
}

chatbotForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const userText = chatbotInput.value.trim();
    if (!userText) return;

    const payload = getUserPayloadFromToken();
    if (!payload || !payload.userId) {
        appendMessage("Session expired. Please log in again.", "ai");
        return;
    }

    appendMessage(userText, "user");
    chatbotInput.value = "";
    chatbotInput.disabled = true;

    const loadingId = "loading-" + Date.now();
    const loadingDiv = document.createElement("div");
    loadingDiv.classList.add("message", "ai-message");
    loadingDiv.id = loadingId;
    loadingDiv.innerHTML = "<em>Thinking...</em>";
    chatbotMessages.appendChild(loadingDiv);
    chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

    try {
        const response = await fetch(AI_API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                message: userText,
                user_id: payload.userId,
                role: payload.role || "owner"
            })
        });

        const data = await response.json();

        const loader = document.getElementById(loadingId);
        if (loader) loader.remove();

        if (!response.ok) {
            appendMessage("Server Error: " + (data.detail || "Connection failed."), "ai");
            return;
        }

        appendMessage(data.reply || "I couldn't process that request.", "ai");

        if (data.reply && data.reply.toLowerCase().includes("success")) {
            fetchProducts();
            fetchUtang();
        }

    } catch (error) {
        console.error("AI Error:", error);
        const loader = document.getElementById(loadingId);
        if (loader) loader.remove();
        appendMessage("Error: Could not connect to the AI engine.", "ai");
    } finally {
        chatbotInput.disabled = false;
        chatbotInput.focus();
    }
});