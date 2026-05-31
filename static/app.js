// Dashboard controller logic
document.addEventListener("DOMContentLoaded", () => {
    // --- TAB SWITCHING ---
    const navButtons = document.querySelectorAll(".nav-btn");
    const panels = document.querySelectorAll(".tab-panel");

    navButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            navButtons.forEach(b => b.classList.remove("active"));
            panels.forEach(p => p.classList.remove("active"));

            btn.classList.add("active");
            const targetTab = btn.getAttribute("data-tab");
            document.getElementById(`${targetTab}-tab`).classList.add("active");
            
            if (targetTab === "logs") {
                fetchLogs();
            }
        });
    });

    // --- SYSTEM STATUS POLL ---
    async function checkStatus() {
        try {
            const response = await fetch("/api/status");
            const data = await response.json();
            
            const sandboxIndicator = document.getElementById("sandbox-indicator");
            const sandboxLabel = document.getElementById("sandbox-label");
            const sandboxDetails = document.getElementById("sandbox-details");

            sandboxIndicator.className = "indicator"; // Reset
            if (data.secure_sandbox === "healthy") {
                sandboxIndicator.classList.add("active");
                sandboxLabel.textContent = "Online";
                sandboxDetails.textContent = "Docker daemon running and isolated environments ready.";
            } else if (data.secure_sandbox === "docker_unreachable") {
                sandboxIndicator.classList.add("warning");
                sandboxLabel.textContent = "Offline";
                sandboxDetails.textContent = "Docker is not running. EPC sandbox triggers will skip execution tests.";
            } else {
                sandboxIndicator.classList.add("danger");
                sandboxLabel.textContent = "Error";
                sandboxDetails.textContent = data.docker_error || "Sandbox system configuration error.";
            }
        } catch (err) {
            console.error("Failed to check status:", err);
        }
    }
    
    // Initial and periodic health checks
    checkStatus();
    setInterval(checkStatus, 15000);

    // --- SIMULATE PR WEBHOOK ---
    const simulateBtn = document.getElementById("simulate-btn");
    simulateBtn.addEventListener("click", async () => {
        simulateBtn.disabled = true;
        simulateBtn.textContent = "Triggering...";
        
        try {
            const res = await fetch("/api/simulate-pr", { method: "POST" });
            const data = await res.json();
            alert("Mock Pull Request webhook successfully dispatched to background thread!");
            fetchLogs();
        } catch (err) {
            alert("Failed to simulate webhook PR trigger.");
        } finally {
            simulateBtn.disabled = false;
            simulateBtn.textContent = "Trigger Mock PR Event";
        }
    });

    // --- PLAYGROUND CORE PIPELINE ANALYSIS & RENDERER ---
    const analyzeBtn = document.getElementById("playground-analyze-btn");
    const canvasViewer = document.getElementById("canvas-viewer");
    
    // Add default mock script inside playground
    document.getElementById("playground-code").value = `import os
import sys

def execute_task(command):
    # SECURITY RISK: Dangerous arbitrary command execution
    return os.system(command)

def main():
    print("Core orchestrator initialized.")
`;

    analyzeBtn.addEventListener("click", async () => {
        const code = document.getElementById("playground-code").value;
        const filename = document.getElementById("playground-filename").value;

        canvasViewer.innerHTML = `<p class="viewport-placeholder">Analyzing code and building layout grid...</p>`;
        
        try {
            const response = await fetch("/api/playground/analyze", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code, filename })
            });
            const data = await response.json();
            
            renderCanvas(data.canvas_json);
        } catch (err) {
            canvasViewer.innerHTML = `<p class="viewport-placeholder" style="color: #ff3366;">Failed to execute code analysis: ${err.message}</p>`;
        }
    });

    function renderCanvas(canvasJson) {
        if (!canvasJson.nodes || canvasJson.nodes.length === 0) {
            canvasViewer.innerHTML = `<p class="viewport-placeholder">Compiled canvas did not contain any nodes.</p>`;
            return;
        }

        canvasViewer.innerHTML = "";
        
        // Build absolute scaled coordinate canvas
        const scene = document.createElement("div");
        scene.className = "canvas-scene";
        
        // Calculate minimal scaling so elements fit cleanly inside workspace (scale by 3)
        const scale = 3.5;
        
        canvasJson.nodes.forEach(node => {
            const card = document.createElement("div");
            card.className = `canvas-card color-${node.color || "6"}`;
            
            // Set styles based on scaled down coordinates
            card.style.left = `${(node.x || 0) / scale + 20}px`;
            card.style.top = `${(node.y || 0) / scale + 20}px`;
            card.style.width = `${(node.width || 450) / (scale * 0.9)}px`;
            card.style.height = `${(node.height || 300) / (scale * 0.9)}px`;
            
            // Format card texts
            const textParts = node.text.split("\n\n");
            const title = textParts[0].replace("### ", "");
            const description = textParts.slice(1).join("\n\n");

            card.innerHTML = `
                <div>
                    <h4>${title}</h4>
                    <p>${description.replace(/\*\*/g, "").replace(/\*/g, "")}</p>
                </div>
                <div class="canvas-card-footer">
                    <span>X: ${node.x} Y: ${node.y}</span>
                    <span>obsidian</span>
                </div>
            `;
            scene.appendChild(card);
        });

        canvasViewer.appendChild(scene);
    }

    // --- SECURE SANDBOX CONSOLE RUNNER ---
    const sandboxRunBtn = document.getElementById("sandbox-run-btn");
    const consoleTerminal = document.getElementById("sandbox-console");

    // Add default mock python script inside sandbox
    document.getElementById("sandbox-code").value = `def test_multiplication():
    assert 5 * 5 == 25
    print("Unit test multiplication passed!")

test_multiplication()
`;

    sandboxRunBtn.addEventListener("click", async () => {
        const code = document.getElementById("sandbox-code").value;
        const command = document.getElementById("sandbox-command").value;

        consoleTerminal.textContent = "Connecting to ephemeral container and initiating code execution...\n";
        
        try {
            const response = await fetch("/api/playground/execute", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code, command })
            });
            const data = await response.json();
            
            if (data.error) {
                consoleTerminal.textContent = `[SANDBOX FAILURE]:\n${data.error}`;
                return;
            }

            consoleTerminal.textContent = `[CONTAINER EXIT CODE]: ${data.exit_code}\n\n[STDOUT / STDERR]:\n${data.stdout}`;
        } catch (err) {
            consoleTerminal.textContent = `[API EXCEPTION]: Failed to run execution endpoint: ${err.message}`;
        }
    });

    // --- PIPELINE RUNS REVIEW LOGS ---
    const logsList = document.getElementById("logs-list");

    async function fetchLogs() {
        try {
            const response = await fetch("/api/logs");
            const logs = await response.json();
            
            if (logs.length === 0) {
                logsList.innerHTML = `<p class="viewport-placeholder">No pipeline executions logged yet. Trigger a simulated PR or pull request event.</p>`;
                return;
            }

            logsList.innerHTML = "";
            
            logs.forEach(log => {
                const card = document.createElement("div");
                card.className = "log-item glass";
                
                card.innerHTML = `
                    <div class="log-item-header">
                        <span class="log-title">PR #${log.pr_id}: ${log.title}</span>
                        <span class="log-files">Files: ${log.files_analyzed.join(", ")}</span>
                    </div>
                    <div class="log-body">
                        <div class="md-view">
                            <h4>PR Review Markdown Comment</h4>
                            <div class="md-content">
                                ${log.markdown_comment.replace(/\n/g, "<br>")}
                            </div>
                        </div>
                        <div class="json-view">
                            <h4>Obsidian Canvas Layout Schema</h4>
                            <pre class="json-pre">${JSON.stringify(log.canvas_json, null, 2)}</pre>
                        </div>
                    </div>
                `;
                logsList.appendChild(card);
            });
        } catch (err) {
            logsList.innerHTML = `<p class="viewport-placeholder" style="color: #ff3366;">Failed to load logs feed.</p>`;
        }
    }
});
