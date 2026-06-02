// 💡 [개선안 1] 전역 변수를 대체할 독립 문서 스코프 설계도(Class) 정의
class CalcSession {
    constructor(id, name) {
        this.id = id;
        this.name = name;

        // 해당 문서 내의 고유 데이터 세트
        this.currentFormula = "";
        this.variables = [];
        this.count = 0;
        this.isDegreeMode = false;
        this.historyLog = [];
        this.uploadedExcelData = [];
        this.excelHeaders = [];

        // 내부 정렬 정보 및 변수 데이터 캐시
        this.sortedFormulaLines = [];
        this.outputVars = [];
        this.tableHeadHtml = "";
        this.tableBodyHtml = "";
        this.variableValues = {}; // 탭 전환 시 입력창 값을 보존하기 위한 오브젝트
    }
}

// 💡 [개선안 1 & 2] 다중 문서 관리를 전담하는 매니저 객체
const sessionManager = {
    sessions: [],
    activeSessionId: 1,
    nextId: 2,

    init() {
        // 첫 번째 기본 문서 인스턴스 기동
        this.sessions.push(new CalcSession(1, "문서 1"));
        this.renderTabs();
        syncUiFromSession();
        updateSavedFormulaSelect();
    },

    getActiveSession() {
        return this.sessions.find(s => s.id === this.activeSessionId);
    },

    addSessionPrompt() {
        const name = prompt("새 문서의 이름을 입력하세요:", `문서 ${this.nextId}`);
        if (!name) return;
        const newSession = new CalcSession(this.nextId, name);
        this.sessions.push(newSession);
        this.activeSessionId = this.nextId;
        this.nextId++;
        this.renderTabs();
        syncUiFromSession();
        switchTab('formulaTab');
    },

    // 💡 [추가] 현재 활성화된 문서의 이름을 동적으로 수정하는 기능
    renameActiveSessionPrompt() {
        const session = this.getActiveSession();
        if (!session) return;

        const oldName = session.name;
        const newName = prompt("변경할 문서의 이름을 입력하세요:", oldName);

        // 입력이 없거나 기존 이름과 같다면 취소
        if (!newName || !newName.trim() || newName.trim() === oldName) return;
        const cleanNewName = newName.trim();

        // 1. 로컬 스토리지(localStorage)에 저장된 이 문서 전용 수식 데이터가 있다면 이름 바꾸기
        let allSaved = JSON.parse(localStorage.getItem('calclink_formulas_scoped') || '{}');
        if (allSaved[oldName]) {
            allSaved[cleanNewName] = allSaved[oldName]; // 새 이름 방에 복사
            delete allSaved[oldName];                    // 이전 이름 방 삭제
            localStorage.setItem('calclink_formulas_scoped', JSON.stringify(allSaved));
        }

        // 2. 현재 세션 인스턴스의 이름 변경
        session.name = cleanNewName;

        // 3. 상단 탭 텍스트 및 UI 셀렉트 박스 즉시 동기화
        this.renderTabs();
        syncUiFromSession();

        alert(`문서 이름이 '${oldName}'에서 '${cleanNewName}'으로 변경되었습니다.`);
    },

    switchSession(id) {
        if (this.activeSessionId === id) return;

        // 1. 떠나기 전 현재 문서의 상태(입력 필드 상태 포함) 백업
        saveCurrentSessionInputs();

        // 2. 타겟 문서로 포인터 전환 및 렌더링 동기화
        this.activeSessionId = id;
        this.renderTabs();
        syncUiFromSession();
    },

    deleteSession(id, event) {
        if (event) event.stopPropagation(); // 탭 전환 이벤트 버블링 차단
        if (this.sessions.length <= 1) {
            alert("최소 한 개의 문서는 유지되어야 합니다.");
            return;
        }
        if (!confirm("이 문서를 닫으시겠습니까? 문서 내 모든 데이터가 소멸합니다.")) return;

        // 지우기 전 백업 스킵을 위해 인덱스 탐색
        const index = this.sessions.findIndex(s => s.id === id);
        this.sessions.splice(index, 1);

        // 현재 보던 문서가 지워지면 첫 번째 문서로 자동 포커싱
        if (this.activeSessionId === id) {
            this.activeSessionId = this.sessions[0].id;
        }
        this.renderTabs();
        syncUiFromSession();
    },

    renderTabs() {
        const container = document.getElementById('docTabs');
        if (!container) return;
        container.innerHTML = this.sessions.map(s => `
            <div class="doc-tab ${s.id === this.activeSessionId ? 'active' : ''}" onclick="sessionManager.switchSession(${s.id})">
                📄 ${s.name}
                <button class="close-btn" onclick="sessionManager.deleteSession(${s.id}, event)">×</button>
            </div>
        `).join('');
    }
};

let activeInput = null;

window.onload = () => {
    activeInput = document.getElementById('formulaInput');
    sessionManager.init();
};

// 활성 문서 변경 시 현재 화면상의 입력값들을 임시 보존 풀에 매핑
function saveCurrentSessionInputs() {
    const session = sessionManager.getActiveSession();
    if (!session) return;
    session.currentFormula = document.getElementById('formulaInput').value;

    session.variableValues = {};
    session.variables.forEach(v => {
        const el = document.getElementById(`var_${v}`);
        if (el) session.variableValues[v] = el.value;
    });
}

// 💡 칠판 교체 시스템: 선택한 문서의 데이터 세트를 UI 엔진에 강제 동기화
function syncUiFromSession() {
    const session = sessionManager.getActiveSession();
    if (!session) return;

    // 수식 텍스트 창 복원
    document.getElementById('formulaInput').value = session.currentFormula;
    renderMath();

    // 각도계 상태 물리 버튼 복원
    const btn = document.getElementById('angleModeBtn');
    if (session.isDegreeMode) {
        btn.innerText = "DEG";
        btn.style.backgroundColor = "#dc3545";
    } else {
        btn.innerText = "RAD";
        btn.style.backgroundColor = "#6c757d";
    }

    // 변수 레이아웃 및 결과 테이블 복원
    if (session.variables.length > 0 || (session.outputVars.length > 0 && session.outputVars[0] !== '결과 (Result)')) {
        renderVariableInputsUi(session);

        // 이전 입력값들 복원 적용
        session.variables.forEach(v => {
            const el = document.getElementById(`var_${v}`);
            if (el && session.variableValues[v] !== undefined) {
                el.value = session.variableValues[v];
            }
        });
    } else {
        document.getElementById('variableInputs').innerHTML = `<span style="color: #dc3545; font-size: 0.9em;">(먼저 '1. 수식 정의' 탭에서 수식을 적용해주세요)</span>`;
        document.getElementById('tableHead').innerHTML = "";
        document.getElementById('tableBody').innerHTML = "";
        document.getElementById('resultTable').style.display = 'none';
        document.getElementById('exportBtn').style.display = 'none';
        document.getElementById('excelBtn').style.display = 'none';

        // 추가: 수식이 없으면 2번 탭 미리보기도 숨김
        const calcFormulaDisplay = document.getElementById('calcTabFormulaDisplay');
        if (calcFormulaDisplay) calcFormulaDisplay.style.display = 'none';
    }

    renderHistory();
    updateMatrixSelect();
    updateGraphVarSelect();

    updateTargetDocSelect();
    updateSavedFormulaSelect();
}

function switchTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));

    document.getElementById(tabId).classList.add('active');
    document.getElementById('btn-' + tabId).classList.add('active');

    if (tabId === 'graphTab') {
        window.dispatchEvent(new Event('resize'));
    }
}

function toggleAngleMode() {
    const session = sessionManager.getActiveSession();
    session.isDegreeMode = !session.isDegreeMode;
    const btn = document.getElementById('angleModeBtn');
    if (session.isDegreeMode) {
        btn.innerText = "DEG";
        btn.style.backgroundColor = "#dc3545";
    } else {
        btn.innerText = "RAD";
        btn.style.backgroundColor = "#6c757d";
    }
}

const origTrig = { sin: math.sin, cos: math.cos, tan: math.tan };
function applyDegreeMode(origFunc) {
    return function (x) {
        const session = sessionManager.getActiveSession();
        // 초기화 전 검사 보호 연산
        const degreeFlag = session ? session.isDegreeMode : false;
        if (!degreeFlag) return origFunc(x);
        if (typeof x === 'number') return origFunc(math.unit(x, 'deg'));
        if (math.typeOf(x) === 'Matrix' || Array.isArray(x)) {
            return math.map(x, val => applyDegreeMode(origFunc)(val));
        }
        return origFunc(x);
    };
}
math.import({ sin: applyDegreeMode(origTrig.sin), cos: applyDegreeMode(origTrig.cos), tan: applyDegreeMode(origTrig.tan) }, { override: true });

function insertText(text, cursorOffset) {
    if (!activeInput) activeInput = document.getElementById('formulaInput');
    const start = activeInput.selectionStart || 0;
    const end = activeInput.selectionEnd || 0;
    const currentValue = activeInput.value || "";
    activeInput.value = currentValue.substring(0, start) + text + currentValue.substring(end);
    const newPos = start + text.length + cursorOffset;
    activeInput.focus();
    activeInput.setSelectionRange(newPos, newPos);
    if (activeInput.id === 'formulaInput') renderMath();
}

function renderMath() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    const displayDiv = document.getElementById('prettyFormula');
    displayDiv.style.flexDirection = 'column';

    if (!formulaText) {
        displayDiv.innerHTML = '<span style="color: #adb5bd; font-size: 0.9em;">수식을 입력하면 여기에 미리보기가 나타납니다.</span>';
        return;
    }
    try {
        let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
        let latexHtml = lines.map(line => {
            let node = math.parse(line);
            let tex = node.toTex({ parenthesis: 'auto' });
            tex = tex.replace(/:=/g, '=');
            tex = tex.replace(/d([a-zA-Z]+)\\_d([a-zA-Z]+)/g, '\\frac{d$1}{d$2}');
            tex = tex.replace(/d([a-zA-Z]+)_\{d([a-zA-Z]+)\}/g, '\\frac{d$1}{d$2}');
            return '<div style="margin: 6px 0;">\\( ' + tex + ' \\)</div>';
        }).join('');

        displayDiv.innerHTML = latexHtml;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });
    } catch (err) { }
}

function handleEnter(e) {
    if (e.key === 'Enter') calculate();
}

function parseFormula() {
    const session = sessionManager.getActiveSession();
    session.currentFormula = document.getElementById('formulaInput').value.trim();
    if (!session.currentFormula) return alert("수식을 입력하세요!");

    try {
        let rawLines = session.currentFormula.split(/\n|;/).map(l => l.trim()).filter(l => l);
        let lines;
        try {
            lines = sortFormulas(rawLines);
            session.sortedFormulaLines = lines;
        } catch (err) {
            return alert(err.message);
        }

        let allSymbols = new Set();
        let assignedVars = new Set();

        lines.forEach(line => {
            let node = math.parse(line);
            if (node.isAssignmentNode) {
                assignedVars.add(node.object.name);
            }
            let symbols = node.filter(n => n.isSymbolNode && typeof math[n.name] === 'undefined' && n.name !== 'pi' && n.name !== 'e');
            symbols.forEach(n => allSymbols.add(n.name));
        });

        session.variables = [...allSymbols].filter(v => !assignedVars.has(v));
        session.outputVars = assignedVars.size > 0 ? [...assignedVars] : ['결과 (Result)'];

        if (session.variables.length === 0 && session.outputVars[0] === '결과 (Result)') {
            return alert("변수가 포함된 수식을 입력하세요.");
        }

        session.tableBodyHtml = "";
        session.count = 0;

        renderVariableInputsUi(session);
        switchTab('calcTab');

    } catch (err) {
        alert("올바르지 않은 수식입니다. 연산자나 줄바꿈을 정확히 써주세요.");
    }
}

function renderVariableInputsUi(session) {
    let inputHtml = "";
    let theadHtml = "<tr><th>No.</th>";

    // --- 추가된 부분: 2번 탭 수식 미리보기 렌더링 ---
    const calcFormulaDisplay = document.getElementById('calcTabFormulaDisplay');
    if (calcFormulaDisplay && session.currentFormula) {
        try {
            let lines = session.currentFormula.split(/\n|;/).map(l => l.trim()).filter(l => l);
            let latexHtml = lines.map(line => {
                let node = math.parse(line);
                let tex = node.toTex({ parenthesis: 'auto' });
                tex = tex.replace(/:=/g, '=');
                tex = tex.replace(/d([a-zA-Z]+)\\_d([a-zA-Z]+)/g, '\\frac{d$1}{d$2}');
                tex = tex.replace(/d([a-zA-Z]+)_\{d([a-zA-Z]+)\}/g, '\\frac{d$1}{d$2}');
                return '<div style="margin: 4px 0;">\\( ' + tex + ' \\)</div>';
            }).join('');
            calcFormulaDisplay.innerHTML = `<div style="font-size: 0.85em; color: #6c757d; margin-bottom: 8px; font-weight: bold;">[현재 적용된 수식]</div>${latexHtml}`;
            calcFormulaDisplay.style.display = 'flex';
            MathJax.typesetPromise([calcFormulaDisplay]).catch(function (err) { });
        } catch (err) {
            calcFormulaDisplay.style.display = 'none';
        }
    } else if (calcFormulaDisplay) {
        calcFormulaDisplay.style.display = 'none';
    }
    // --------------------------------------------------

    session.variables.forEach(v => {
        let displayV = v;
        let match = displayV.match(/^d([a-zA-Z]+)_d([a-zA-Z]+)$/);
        if (match) displayV = `\\frac{d${match[1]}}{d${match[2]}}`;

        inputHtml += `<label><b>${displayV}</b>: </label><input type="text" class="matrix-input" id="var_${v}" onkeypress="handleEnter(event)" onfocus="activeInput = this"> `;
        theadHtml += `<th>\\( ${displayV} \\)</th>`;
    });

    inputHtml += `<button onclick="calculate()">계산(Enter)</button>`;

    session.outputVars.forEach(v => {
        let displayV = v;
        let match = displayV.match(/^d([a-zA-Z]+)_d([a-zA-Z]+)$/);
        if (match) displayV = `\\frac{d${match[1]}}{d${match[2]}}`;
        theadHtml += `<th style="background-color: #e2e3e5; color: #0056b3;">\\( ${v === '결과 (Result)' ? '결과' : displayV} \\)</th>`;
    });
    theadHtml += `</tr>`;

    session.tableHeadHtml = theadHtml;

    document.getElementById('variableInputs').innerHTML = inputHtml;
    document.getElementById('tableHead').innerHTML = theadHtml;
    document.getElementById('tableBody').innerHTML = session.tableBodyHtml;

    document.getElementById('resultTable').style.display = 'table';
    document.getElementById('exportBtn').style.display = 'block';
    document.getElementById('excelBtn').style.display = 'block';

    updateMatrixSelect();
    updateGraphVarSelect();
    MathJax.typesetPromise([document.getElementById('tableHead')]);

    if (session.variables.length > 0) {
        setTimeout(() => {
            const firstInput = document.getElementById(`var_${session.variables[0]}`);
            if (firstInput) firstInput.focus();
        }, 100);
    }
}

function updateGraphVarSelect() {
    const session = sessionManager.getActiveSession();
    const selectX = document.getElementById('graphTargetVar');
    const selectY2 = document.getElementById('graphTargetVar2'); // 💡 3D용 두 번째 변수 추가
    const selectY = document.getElementById('graphTargetVarY');

    if (!selectX || !selectY || !selectY2) return;

    selectX.innerHTML = '';
    selectY2.innerHTML = '<option value="">(없음 - 2D 모드)</option>'; // 기본값

    if (!session.variables || session.variables.length === 0) {
        selectX.innerHTML = '<option value="">(변수 없음)</option>';
    } else {
        session.variables.forEach(v => {
            let optX = document.createElement('option');
            optX.value = v; optX.innerText = v;
            if (v === 'x') optX.selected = true;
            selectX.appendChild(optX);

            let optY2 = document.createElement('option');
            optY2.value = v; optY2.innerText = v;
            // y라는 변수가 있다면 3D Y축 기본값으로 자동 선택
            if (v === 'y') optY2.selected = true;
            selectY2.appendChild(optY2);
        });
    }

    selectY.innerHTML = '';
    if (!session.outputVars || session.outputVars.length === 0) {
        selectY.innerHTML = '<option value="">(결과 없음)</option>';
    } else {
        session.outputVars.forEach(v => {
            let opt = document.createElement('option');
            opt.value = v; opt.innerText = v;
            selectY.appendChild(opt);
        });
    }
}

function calculate() {
    const session = sessionManager.getActiveSession();
    let scope = {};
    session.count++;
    let rowHtml = `<tr><td>${session.count}</td>`;
    let currentInputs = {};

    for (let v of session.variables) {
        let varEl = document.getElementById(`var_${v}`);
        let rawValue = varEl ? varEl.value : "0";
        currentInputs[v] = rawValue;
        let val;
        try {
            val = math.evaluate(rawValue);
            if (val === undefined) throw new Error();
        } catch (e) {
            session.count--;
            return alert(`'${v}'에 올바른 값이나 수식을 입력하세요.`);
        }
        scope[v] = val;
        let displayVal = (math.typeOf(val) === 'Matrix' || Array.isArray(val) || math.typeOf(val) === 'Unit') ? math.format(val) : rawValue;
        rowHtml += `<td>${displayVal}</td>`;
    }

    try {
        let lines = session.sortedFormulaLines.length > 0 ? session.sortedFormulaLines : session.currentFormula.split(/\n|;/).map(l => l.trim()).filter(l => l);
        let results = math.evaluate(lines, scope);

        let lastCleanResult = "";
        session.outputVars.forEach(outVar => {
            let resultVal = (outVar === '결과 (Result)') ? results[results.length - 1] : scope[outVar];
            let cleanResult;
            if (math.typeOf(resultVal) === 'Matrix' || Array.isArray(resultVal)) {
                cleanResult = math.format(resultVal, { precision: 5 });
            } else if (math.typeOf(resultVal) === 'Unit') {
                cleanResult = math.format(resultVal, { precision: 6 });
            } else {
                cleanResult = (typeof resultVal === 'number') ? math.round(resultVal, 6) : math.format(resultVal, { precision: 6 });
            }

            rowHtml += `<td style="background-color: #f8f9fa;"><b>${cleanResult}</b></td>`;
            lastCleanResult = cleanResult;
        });

        rowHtml += `</tr>`;
        document.getElementById('tableBody').innerHTML += rowHtml;
        session.tableBodyHtml = document.getElementById('tableBody').innerHTML;

        let resultLog = session.outputVars.length > 1 ? "[다중 결과 도출]" : lastCleanResult;
        addHistoryLog(session.currentFormula.replace(/\n/g, '; '), currentInputs, resultLog);

        if (session.variables.length > 0) {
            const firstInput = document.getElementById(`var_${session.variables[0]}`);
            if (firstInput) {
                firstInput.focus();
                firstInput.select();
            }
        }

    } catch (err) {
        session.count--;
        alert("계산 오류: 입력한 단위가 맞지 않거나 연산이 불가능합니다.");
    }
}

function addHistoryLog(formula, inputs, result) {
    const session = sessionManager.getActiveSession();
    session.historyLog.push({ formula: formula, inputs: inputs, result: result });
    renderHistory();
}

function renderHistory() {
    const session = sessionManager.getActiveSession();
    const listEl = document.getElementById('historyList');
    if (!session || !session.historyLog || session.historyLog.length === 0) {
        listEl.innerHTML = '<li style="color: #6c757d; font-size: 0.9em; text-align: center; padding: 15px; background: #f8f9fa;">아직 계산 이력이 없습니다.</li>';
        return;
    }

    let html = "";
    for (let i = session.historyLog.length - 1; i >= 0; i--) {
        const item = session.historyLog[i];
        const varString = Object.entries(item.inputs).map(([k, v]) => `${k}=${v}`).join(', ');
        html += `
            <li class="history-item" onclick="loadHistoryItem(${i})" title="클릭하면 이 계산 시점으로 복원합니다.">
                <div>
                    <span class="history-formula">${item.formula}</span>
                    <span class="history-vars">(${varString})</span>
                </div>
                <span class="history-result">${item.result}</span>
            </li>
        `;
    }
    listEl.innerHTML = html;
}

function loadHistoryItem(index) {
    const session = sessionManager.getActiveSession();
    const item = session.historyLog[index];
    if (!item) return;

    document.getElementById('formulaInput').value = item.formula;
    renderMath();
    parseFormula();

    for (let v in item.inputs) {
        const inputEl = document.getElementById(`var_${v}`);
        if (inputEl) {
            inputEl.value = item.inputs[v];
        }
    }
}

function clearHistory() {
    if (confirm("현재 세션의 계산 이력을 모두 삭제하시겠습니까?")) {
        const session = sessionManager.getActiveSession();
        session.historyLog = [];
        renderHistory();
    }
}

function updateTargetDocSelect() {
    const select = document.getElementById('targetDocSelect');
    if (!select) return;
    const activeSession = sessionManager.getActiveSession();
    if (!activeSession) return;

    // 현재 열려있는 모든 문서를 옵션으로 만들고, 현재 보고 있는 문서를 기본 선택 상태로 둠
    select.innerHTML = sessionManager.sessions.map(s =>
        `<option value="${s.name}" ${s.id === activeSession.id ? 'selected' : ''}>📁 ${s.name}</option>`
    ).join('');
}

function saveFormula() {
    const formula = document.getElementById('formulaInput').value.trim();
    const name = document.getElementById('saveNameInput').value.trim();
    const targetDocName = document.getElementById('targetDocSelect').value; // 선택한 타겟 문서

    if (!formula) return alert("저장할 수식을 먼저 입력하세요.");
    if (!name) return alert("수식의 이름을 입력해 주세요.");
    if (!targetDocName) return alert("저장할 문서를 선택해 주세요.");

    // 기존 데이터 충돌을 막기 위해 'calclink_formulas_scoped'라는 새로운 저장소 키 사용
    let allSaved = JSON.parse(localStorage.getItem('calclink_formulas_scoped') || '{}');
    if (!allSaved[targetDocName]) allSaved[targetDocName] = {}; // 해당 문서 이름의 방이 없으면 생성

    allSaved[targetDocName][name] = formula; // 문서 이름의 방 안에 수식 저장
    localStorage.setItem('calclink_formulas_scoped', JSON.stringify(allSaved));

    document.getElementById('saveNameInput').value = "";

    // 현재 보고 있는 문서와 저장한 문서가 같다면 드롭다운 즉시 갱신
    if (sessionManager.getActiveSession().name === targetDocName) {
        updateSavedFormulaSelect();
    }

    alert(`'${targetDocName}' 문서 전용으로 '${name}' 수식이 성공적으로 저장되었습니다.`);
}

function updateSavedFormulaSelect() {
    const select = document.getElementById('savedFormulasSelect');
    const session = sessionManager.getActiveSession();
    if (!select || !session) return;

    const currentDocName = session.name;
    select.innerHTML = `<option value="">📂 [${currentDocName}] 저장된 수식...</option>`;

    let allSaved = JSON.parse(localStorage.getItem('calclink_formulas_scoped') || '{}');
    let docSaved = allSaved[currentDocName] || {}; // 현재 문서 전용 수식들만 가져옴

    for (let name in docSaved) {
        let opt = document.createElement('option');
        opt.value = name;
        let displayFormula = docSaved[name].replace(/\n/g, ', ');
        opt.innerText = `${name} (${displayFormula})`;
        select.appendChild(opt);
    }
}

function loadFormula() {
    const select = document.getElementById('savedFormulasSelect');
    const name = select.value;
    if (!name) return;

    const session = sessionManager.getActiveSession();
    const currentDocName = session.name;

    let allSaved = JSON.parse(localStorage.getItem('calclink_formulas_scoped') || '{}');
    let docSaved = allSaved[currentDocName] || {};

    if (docSaved[name]) {
        document.getElementById('formulaInput').value = docSaved[name];
        renderMath();
    }
    select.value = ""; // 다른 수식도 쉽게 누를 수 있게 선택 초기화
}

function deleteFormula() {
    const select = document.getElementById('savedFormulasSelect');
    const name = select.value;
    if (!name) return alert("삭제할 수식을 목록에서 먼저 선택해주세요.");

    const session = sessionManager.getActiveSession();
    const currentDocName = session.name;

    if (confirm(`현재 문서('${currentDocName}')에서 '${name}' 수식을 삭제하시겠습니까?`)) {
        let allSaved = JSON.parse(localStorage.getItem('calclink_formulas_scoped') || '{}');

        if (allSaved[currentDocName] && allSaved[currentDocName][name]) {
            delete allSaved[currentDocName][name];

            // 해당 문서에 더 이상 남은 수식이 없다면 문서 객체 자체를 깔끔하게 제거
            if (Object.keys(allSaved[currentDocName]).length === 0) {
                delete allSaved[currentDocName];
            }

            localStorage.setItem('calclink_formulas_scoped', JSON.stringify(allSaved));
            updateSavedFormulaSelect();
            alert("삭제되었습니다.");
        }
    }
}

function drawGraph() {
    const session = sessionManager.getActiveSession();
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("수식이 없습니다. 수식을 먼저 적용해주세요.");

    const targetVarX = document.getElementById('graphTargetVar').value;
    const targetVarY2 = document.getElementById('graphTargetVar2').value; // 💡 두 번째 입력 변수(3D용)

    const selectYEl = document.getElementById('graphTargetVarY');
    const selectedYVars = Array.from(selectYEl.selectedOptions).map(opt => opt.value).filter(val => val);

    if (!targetVarX) return alert("X축으로 사용할 변수를 선택해주세요.");
    if (selectedYVars.length === 0) return alert("결과 변수를 최소 하나 이상 선택해주세요.");

    const minX = parseFloat(document.getElementById('graphXMin').value);
    const maxX = parseFloat(document.getElementById('graphXMax').value);
    const minY = parseFloat(document.getElementById('graphYMin').value);
    const maxY = parseFloat(document.getElementById('graphYMax').value);

    try {
        let lines = session.sortedFormulaLines.length > 0 ? session.sortedFormulaLines : formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
        const compiledLines = lines.map(line => math.compile(line));

        // ==========================================
        // 🚀 1. 3D 그래프 모드 (두 번째 입력 변수가 있을 때)
        // ==========================================
        if (targetVarY2) {
            if (targetVarX === targetVarY2) return alert("X축과 Y축(입력2) 변수를 서로 다르게 설정해주세요.");
            if (isNaN(minY) || isNaN(maxY) || minY >= maxY) return alert("Y축(3D) 범위를 정확히 지정하세요.");

            const xValues = [];
            const yValues = [];
            const zValuesMap = {};
            selectedYVars.forEach(yVar => zValuesMap[yVar] = []);

            // 💡 3D는 연산량이 폭증하므로(N x N), 해상도(steps)를 50으로 조절합니다 (총 2,500회 연산).
            const steps = 50;
            const dx = (maxX - minX) / steps;
            const dy = (maxY - minY) / steps;

            for (let i = 0; i <= steps; i++) {
                xValues.push(minX + i * dx);
                yValues.push(minY + i * dy);
            }

            // 2차원 배열(그리드) 생성 루프 (Plotly 3D surface는 z[y_index][x_index] 구조를 요구함)
            for (let j = 0; j <= steps; j++) {
                let axisValY = yValues[j];

                selectedYVars.forEach(v => zValuesMap[v].push([])); // 새로운 Y행(row) 추가

                for (let i = 0; i <= steps; i++) {
                    let axisValX = xValues[i];

                    let scope = {};
                    scope[targetVarX] = axisValX;
                    scope[targetVarY2] = axisValY;

                    // 나머지 변수들 고정값 대입
                    session.variables.forEach(v => {
                        if (v !== targetVarX && v !== targetVarY2) {
                            let varEl = document.getElementById(`var_${v}`);
                            if (varEl && varEl.value) {
                                try { scope[v] = math.evaluate(varEl.value); } catch (e) { }
                            } else { scope[v] = 1; }
                        }
                    });

                    let results = [];
                    for (let comp of compiledLines) results.push(comp.evaluate(scope));

                    selectedYVars.forEach(targetVarY => {
                        let z = (targetVarY === '결과 (Result)') ? results[results.length - 1] : scope[targetVarY];
                        if (math.typeOf(z) === 'Unit') z = math.number(z);
                        if (typeof z === 'object' && z.isComplex) z = z.re; // 복소수 허수부 버림
                        if (typeof z !== 'number' || !isFinite(z)) z = null; // 발산하거나 정의되지 않는 영역 뚫리게 처리

                        zValuesMap[targetVarY][j].push(z);
                    });
                }
            }

            const traces = selectedYVars.map((targetVarY, index) => {
                return {
                    z: zValuesMap[targetVarY],
                    x: xValues,
                    y: yValues,
                    type: 'surface',
                    name: `${targetVarY}`,
                    showscale: index === 0, // 첫 번째 곡면에만 컬러바 표시
                    opacity: selectedYVars.length > 1 ? 0.8 : 1.0 // 곡면이 여러 개면 반투명 처리(단면 관찰용)
                };
            });

            const layout = {
                title: `3D 그래프 시각화`,
                scene: {
                    xaxis: { title: `${targetVarX}` },
                    yaxis: { title: `${targetVarY2}` },
                    zaxis: { title: `결과 값` }
                },
                margin: { t: 50, b: 10, l: 10, r: 10 },
                paper_bgcolor: '#fafafa', plot_bgcolor: '#ffffff'
            };

            Plotly.newPlot('graphPlot', traces, layout, { responsive: true });

            // ==========================================
            // 🚀 2. 2D 그래프 모드 (기존 다중 선 그래프 로직)
            // ==========================================
        } else {
            const xValues = [];
            const yValuesMap = {};
            selectedYVars.forEach(yVar => yValuesMap[yVar] = []);

            const steps = 250;
            const dx = (maxX - minX) / steps;

            for (let i = 0; i <= steps; i++) {
                let axisVal = minX + i * dx;
                xValues.push(axisVal);

                let scope = {};
                scope[targetVarX] = axisVal;

                session.variables.forEach(v => {
                    if (v !== targetVarX) {
                        let varEl = document.getElementById(`var_${v}`);
                        if (varEl && varEl.value) {
                            try { scope[v] = math.evaluate(varEl.value); } catch (e) { }
                        } else { scope[v] = 1; }
                    }
                });

                let results = [];
                for (let comp of compiledLines) results.push(comp.evaluate(scope));

                selectedYVars.forEach(targetVarY => {
                    let y = (targetVarY === '결과 (Result)') ? results[results.length - 1] : scope[targetVarY];
                    if (math.typeOf(y) === 'Unit') y = math.number(y);
                    if (typeof y === 'object' && y.isComplex) y = y.re;
                    yValuesMap[targetVarY].push(y);
                });
            }

            const traces = selectedYVars.map(targetVarY => {
                return {
                    x: xValues,
                    y: yValuesMap[targetVarY],
                    type: 'scatter',
                    mode: 'lines',
                    name: `${targetVarY}`
                };
            });

            const layout = {
                title: `2D 다중 함수 그래프 시각화`,
                xaxis: { title: `${targetVarX} 축`, gridcolor: '#e9ecef' },
                yaxis: { title: `결과 값`, gridcolor: '#e9ecef' },
                margin: { t: 50, b: 50, l: 60, r: 30 },
                paper_bgcolor: '#fafafa', plot_bgcolor: '#ffffff',
                showlegend: true
            };

            Plotly.newPlot('graphPlot', traces, layout, { responsive: true });
        }
    } catch (err) {
        alert("그래프를 생성하지 못했습니다. 수식이나 범위 설정을 확인하세요.");
        console.error(err);
    }
}

function downloadGraphImage() {
    const plotDiv = document.getElementById('graphPlot');
    if (!plotDiv || !plotDiv.data || plotDiv.data.length === 0) return alert("먼저 그래프를 생성해 주세요.");
    Plotly.downloadImage(plotDiv, { format: 'png', width: 900, height: 500, filename: 'calclink_graph' });
}

function exportMarkdown() {
    const session = sessionManager.getActiveSession();
    let md = "";
    const headers = ["No.", ...session.variables, ...session.outputVars];
    md += "| " + headers.join(" | ") + " |\n";
    md += "| " + headers.map(() => ":---:").join(" | ") + " |\n";
    document.querySelectorAll('#tableBody tr').forEach(row => {
        const cells = Array.from(row.querySelectorAll('td')).map(td => td.innerText);
        md += "| " + cells.join(" | ") + " |\n";
    });
    navigator.clipboard.writeText(md).then(() => alert("마크다운 표가 클립보드에 복사되었습니다!"));
}

function exportExcel() {
    const session = sessionManager.getActiveSession();
    if (session.count === 0) return alert("내보낼 데이터가 없습니다.");

    const headers = ["No.", ...session.variables, ...session.outputVars];
    let dataArray = [headers];

    document.querySelectorAll('#tableBody tr').forEach(row => {
        const cells = Array.from(row.querySelectorAll('td')).map(td => {
            let val = td.innerText;
            return isNaN(Number(val)) ? val : Number(val);
        });
        dataArray.push(cells);
    });

    const ws = XLSX.utils.aoa_to_sheet(dataArray);
    const range = XLSX.utils.decode_range(ws['!ref']);

    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellRef = XLSX.utils.encode_cell({ c: C, r: R });
            if (!ws[cellRef]) continue;

            let borderStyle = {
                top: { style: "thin", color: { rgb: "000000" } },
                bottom: { style: "thin", color: { rgb: "000000" } },
                left: { style: "thin", color: { rgb: "000000" } },
                right: { style: "thin", color: { rgb: "000000" } }
            };

            if (R === range.s.r) borderStyle.top.style = "medium";
            if (R === range.e.r) borderStyle.bottom.style = "medium";
            if (C === range.s.c) borderStyle.left.style = "medium";
            if (C === range.e.c) borderStyle.right.style = "medium";

            if (R === 0) {
                ws[cellRef].s = {
                    font: { bold: true, color: { rgb: "FFFFFF" } },
                    fill: { fgColor: { rgb: "4F81BD" } },
                    alignment: { horizontal: "center", vertical: "center" },
                    border: borderStyle
                };
            } else {
                ws[cellRef].s = {
                    alignment: { horizontal: C === 0 ? "center" : "right", vertical: "center" },
                    border: borderStyle
                };
            }
        }
    }

    const wscols = headers.map(h => ({ wch: Math.max(h.length + 8, 12) }));
    ws['!cols'] = wscols;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "계산결과");
    XLSX.writeFile(wb, "calclink_result_styled.xlsx");
}

function deriveFormula() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 미분할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 미분할까요?`, "x");
    if (!targetVar) return;

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let derivativeNode = math.derivative(rightSide, targetVar);
        let simplified = math.simplify(derivativeNode);

        let originalTex = math.parse(rightSide).toTex({ parenthesis: 'auto' });
        let derivTex = simplified.toTex({ parenthesis: 'auto' });

        let latexStr = leftSide
            ? `\\frac{d ${leftSide}}{d ${targetVar}} = ${derivTex}`
            : `\\frac{d}{d ${targetVar}} \\left( ${originalTex} \\right) = ${derivTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #ff9800; font-weight: bold; font-size: 0.9em;">[미분 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 미분된 결과를 수식 입력창에 적용하여 계속 계산하시겠습니까?")) {
                let newPrefix = leftSide ? `d${leftSide}_d${targetVar} = ` : "";
                document.getElementById('formulaInput').value = newPrefix + simplified.toString();
                renderMath();
            }
        }, 300);

    } catch (err) {
        alert("이 수식은 미분할 수 없거나 문법이 잘못되었습니다.\n(상세: " + err.message + ")");
    }
}

function calculateIntegration() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 정적분할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 적분할까요?`, "x");
    if (!targetVar) return;

    let a = prompt("시작점 (a)를 기호나 숫자로 입력하세요 (예: 0, pi/2):", "0");
    let b = prompt("끝점 (b)를 기호나 숫자로 입력하세요 (예: pi, 2*pi):", "pi");
    if (a === null || a === "" || b === null || b === "") return;

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let originalTex = nerdamer(rightSide).toTeX();
        let aTex = nerdamer(a).toTeX();
        let bTex = nerdamer(b).toTeX();

        let indefinite = nerdamer(`integrate(${rightSide}, ${targetVar})`);
        let fb = nerdamer(indefinite.text(), { [targetVar]: b });
        let fa = nerdamer(indefinite.text(), { [targetVar]: a });

        let finalVal = nerdamer(`(${fb.text()}) - (${fa.text()})`).evaluate().toString();
        let resultTex = nerdamer(finalVal).toTeX();

        let latexStr = leftSide
            ? `\\int_{${aTex}}^{${bTex}} ${leftSide} \\, d${targetVar} = \\int_{${aTex}}^{${bTex}} \\left( ${originalTex} \\right) \\, d${targetVar} = ${resultTex}`
            : `\\int_{${aTex}}^{${bTex}} \\left( ${originalTex} \\right) \\, d${targetVar} = ${resultTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #9c27b0; font-weight: bold; font-size: 0.9em;">[기호적 정적분 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

    } catch (err) {
        alert("정적분 계산 중 오류가 발생했습니다. 수식이나 적분 구간을 확인해주세요.\n(상세: " + err.message + ")");
    }
}

function generateMatrixGrid() {
    const rows = parseInt(document.getElementById('matRow').value);
    const cols = parseInt(document.getElementById('matCol').value);
    const container = document.getElementById('matrixGridContainer');
    if (rows < 1 || cols < 1) return alert("행과 열은 1 이상이어야 합니다.");
    let html = '<table style="width: auto; background: #fff;">';
    for (let i = 0; i < rows; i++) {
        html += '<tr>';
        for (let j = 0; j < cols; j++) {
            html += `<td style="padding: 5px;"><input type="number" id="matCell_${i}_${j}" style="width: 70px; text-align: center;" value="0"></td>`;
        }
        html += '</tr>';
    }
    html += '</table>';
    container.innerHTML = html;
}

function applyMatrixToVar() {
    const rows = parseInt(document.getElementById('matRow').value);
    const cols = parseInt(document.getElementById('matCol').value);
    const targetVar = document.getElementById('matrixTargetVar').value;
    let matrixArr = [];
    for (let i = 0; i < rows; i++) {
        let rowArr = [];
        for (let j = 0; j < cols; j++) {
            rowArr.push(document.getElementById(`matCell_${i}_${j}`).value || 0);
        }
        matrixArr.push(`[${rowArr.join(", ")}]`);
    }
    let targetInput = document.getElementById(`var_${targetVar}`);
    if (targetInput) {
        targetInput.value = `[${matrixArr.join(", ")}]`;
        targetInput.style.backgroundColor = "#d4edda";
        setTimeout(() => targetInput.style.backgroundColor = "", 1000);
        switchTab('calcTab');
        targetInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
        alert("대상 변수 입력창을 찾을 수 없습니다. 수식을 먼저 적용하세요.");
    }
}

function updateMatrixSelect() {
    const session = sessionManager.getActiveSession();
    const select = document.getElementById('matrixTargetVar');
    if (!select) return;
    select.innerHTML = '';
    if (!session.variables || session.variables.length === 0) {
        select.innerHTML = '<option value="">(먼저 수식을 적용하세요)</option>';
    } else {
        session.variables.forEach(v => {
            let opt = document.createElement('option');
            opt.value = v; opt.innerText = `변수 '${v}'에 삽입`;
            select.appendChild(opt);
        });
    }
}

function sortFormulas(lines) {
    let parsedLines = [];
    let graph = {};
    let assignedVarsMap = {};

    for (let line of lines) {
        try {
            let node = math.parse(line);
            if (node.isAssignmentNode) {
                let assignedVar = node.object.name;
                let dependencies = [];
                node.value.filter(n => {
                    if (n.isSymbolNode && typeof math[n.name] === 'undefined' && n.name !== 'pi' && n.name !== 'e') {
                        dependencies.push(n.name);
                    }
                });
                graph[assignedVar] = dependencies;
                assignedVarsMap[assignedVar] = line;
                parsedLines.push({ type: 'assignment', assigned: assignedVar, deps: dependencies, line: line });
            } else {
                parsedLines.push({ type: 'expression', deps: [], line: line });
            }
        } catch (e) {
            parsedLines.push({ type: 'error', line: line });
        }
    }

    let sortedLines = [];
    let visited = {};
    let visiting = {};

    function visit(nodeVar) {
        if (visiting[nodeVar]) {
            throw new Error(`⚠️ 무한 루프(순환 참조) 감지!\n'${nodeVar}' 변수가 자기 자신을 참조하는 굴레에 빠졌습니다.`);
        }
        if (visited[nodeVar]) return;
        visiting[nodeVar] = true;
        let deps = graph[nodeVar] || [];
        for (let dep of deps) {
            if (graph.hasOwnProperty(dep)) {
                visit(dep);
            }
        }
        visiting[nodeVar] = false;
        visited[nodeVar] = true;
        sortedLines.push(assignedVarsMap[nodeVar]);
    }

    for (let v in graph) {
        if (!visited[v]) visit(v);
    }
    for (let item of parsedLines) {
        if (item.type === 'expression' || item.type === 'error') {
            sortedLines.push(item.line);
        }
    }
    return sortedLines;
}

function calculateIndefiniteIntegration() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 부정적분할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 부정적분할까요?`, "x");
    if (!targetVar) return;

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let integrated = Algebrite.integral(rightSide, targetVar).toString();
        let originalTex = math.parse(rightSide).toTex({ parenthesis: 'auto' });
        let resultTex = math.parse(integrated).toTex({ parenthesis: 'auto' });

        let prefixTex = leftSide ? `\\int (${leftSide}) \\, d${targetVar}` : `\\int \\left( ${originalTex} \\right) \\, d${targetVar}`;
        let latexStr = `${prefixTex} = ${resultTex} + C`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #28a745; font-weight: bold; font-size: 0.9em;">[부정적분 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 부정적분 결과를 수식 입력창에 적용하시겠습니까?\n(적분 상수 C는 제외하고 입력됩니다.)")) {
                let newPrefix = leftSide ? `int_${leftSide} = ` : "";
                document.getElementById('formulaInput').value = newPrefix + integrated;
                renderMath();
            }
        }, 300);

    } catch (err) {
        alert("이 수식은 부정적분 할 수 없거나 복잡하여 지원되지 않습니다.\n(상세: " + err.message + ")");
    }
}

function importExcel(event) {
    const session = sessionManager.getActiveSession();
    const file = event.target.files[0];
    if (!file) return;

    if (!session.variables || session.variables.length === 0) {
        alert("먼저 '1. 수식 정의' 탭에서 수식을 적용하여 변수를 생성해주세요.");
        event.target.value = "";
        return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];
            const jsonData = XLSX.utils.sheet_to_json(worksheet);

            if (jsonData.length === 0) {
                alert("엑셀 파일에 데이터가 비어있습니다.");
                return;
            }

            session.uploadedExcelData = jsonData;
            session.excelHeaders = Object.keys(jsonData[0]);

            const mappingFieldsContainer = document.getElementById('mappingFields');
            mappingFieldsContainer.innerHTML = '';

            session.variables.forEach(v => {
                let rowDiv = document.createElement('div');
                rowDiv.style.display = 'flex';
                rowDiv.style.alignItems = 'center';
                rowDiv.style.justifyContent = 'space-between';
                rowDiv.style.gap = '15px';

                let label = document.createElement('label');
                label.innerHTML = `수식 변수 [ <b>${v}</b> ] 에 대입할 열:`;

                let select = document.createElement('select');
                select.id = `map_var_${v}`;
                select.style.padding = '6px';
                select.style.flex = '0.6';

                let defaultOpt = document.createElement('option');
                defaultOpt.value = ''; defaultOpt.innerText = '-- 연결 안 함 --';
                select.appendChild(defaultOpt);

                session.excelHeaders.forEach(header => {
                    let opt = document.createElement('option');
                    opt.value = header; opt.innerText = header;
                    if (header.trim().toLowerCase() === v.trim().toLowerCase()) {
                        opt.selected = true;
                    }
                    select.appendChild(opt);
                });

                rowDiv.appendChild(label); rowDiv.appendChild(select);
                mappingFieldsContainer.appendChild(rowDiv);
            });

            document.getElementById('excelMappingSection').style.display = 'block';

        } catch (err) {
            alert("엑셀 파싱 도중 에러가 발생했습니다.");
        }
    };
    reader.readAsArrayBuffer(file);
}

function executeMappedExcelCalculation() {
    const session = sessionManager.getActiveSession();
    if (!session.uploadedExcelData || session.uploadedExcelData.length === 0) return alert("연동할 데이터가 없습니다.");

    let mappings = {};
    session.variables.forEach(v => {
        const selectedHeader = document.getElementById(`map_var_${v}`).value;
        if (selectedHeader) mappings[v] = selectedHeader;
    });

    if (Object.keys(mappings).length === 0) {
        return alert("적어도 한 개 이상의 변수 항목을 매핑해야 합니다.");
    }

    let successCount = 0;
    session.uploadedExcelData.forEach(row => {
        let hasValidData = false;
        session.variables.forEach(v => {
            const inputEl = document.getElementById(`var_${v}`);
            const targetKey = mappings[v];
            if (inputEl && targetKey && row[targetKey] !== undefined) {
                inputEl.value = row[targetKey];
                hasValidData = true;
            }
        });

        if (hasValidData) {
            calculate();
            successCount++;
        }
    });

    alert(`✅ 총 ${successCount}건의 엑셀 데이터 연산을 완료했습니다!`);
    document.getElementById('excelMappingSection').style.display = 'none';
    document.getElementById('excelInput').value = '';
}

function solveEquation() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 풀고자 하는 방정식을 입력하세요.\n(예: x^2 - 5x + 6 = 0)");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    if (!targetEquation.includes('=')) {
        return alert("방정식을 풀려면 수식에 등호(=)가 포함되어야 합니다.");
    }

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 해(Root)를 구할까요?`, "x");
    if (!targetVar) return;

    try {
        let solutions = nerdamer.solveEquations(targetEquation, targetVar);
        let solStr = solutions.toString();
        let originalTex = nerdamer(targetEquation).toTeX();
        let resultTex = nerdamer(solStr).toTeX();

        let latexStr = `${originalTex} \\quad \\Rightarrow \\quad ${targetVar} = ${resultTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #e91e63; font-weight: bold; font-size: 0.9em;">[방정식 풀이 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

    } catch (err) {
        alert("방정식을 풀 수 없습니다. 문법을 확인해 주세요.\n(상세: " + err.message + ")");
    }
}

function expandFormula() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 전개할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let expanded = nerdamer(`expand(${rightSide})`).toString();
        let originalTex = nerdamer(rightSide).toTeX();
        let expandedTex = nerdamer(expanded).toTeX();

        let latexStr = leftSide ? `${leftSide} = ${expandedTex}` : `${originalTex} \\quad \\Rightarrow \\quad ${expandedTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #007bff; font-weight: bold; font-size: 0.9em;">[수식 전개 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 전개된 결과를 수식 입력창에 적용하시겠습니까?")) {
                let newPrefix = leftSide ? `${leftSide} = ` : "";
                document.getElementById('formulaInput').value = newPrefix + expanded;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("수식을 전개하지 못했습니다. (상세: " + err.message + ")");
    }
}

// 💡 [개선] 복소수 근(허수)까지 분해할 수 있도록 지원하는 인수분해 함수
function factorFormula() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 인수분해할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let finalFactored = "";
        let vars = nerdamer(rightSide).variables();

        // 1변수 다항식인 경우, 무리수/허수 근을 찾아 강제 인수분해
        if (vars.length === 1) {
            let targetVar = vars[0];
            try {
                let roots = nerdamer.solveEquations(rightSide, targetVar);

                if (roots && roots.length >= 2) {
                    let factorsStr = roots.map(r => `(${targetVar} - (${r.toString()}))`).join(' * ');

                    // 💡 [수정됨] 극한(limit)을 버리고, (원래 식 / 전개된 근의 곱)을 약분하여 최고차항 계수(A)를 정확하게 추출합니다.
                    let A = nerdamer(`simplify((${rightSide}) / expand(${factorsStr}))`).toString();

                    // 나눗셈 결과에 여전히 변수가 남아있다면(예상치 못한 식 구조), 안전하게 1로 처리
                    if (nerdamer(A).variables().includes(targetVar)) {
                        A = "1";
                    }

                    if (A !== "0" && A !== "1") {
                        if (A === "-1") finalFactored = `-${factorsStr}`;
                        else finalFactored = `${A} * ${factorsStr}`;
                    } else {
                        finalFactored = factorsStr;
                    }
                }
            } catch (e) {
                console.warn("근을 통한 강제 인수분해 실패, 기본 factor 연산으로 넘어갑니다.", e);
            }
        }

        // 1차식이거나 강제 분해가 실패했을 경우 기본 유리수 인수분해(factor) 사용
        if (!finalFactored) {
            finalFactored = nerdamer(`factor(${rightSide})`).toString();
        }

        let originalTex = nerdamer(rightSide).toTeX();
        let factoredTex = nerdamer(finalFactored).toTeX();

        let latexStr = leftSide ? `${leftSide} = ${factoredTex}` : `${originalTex} \\quad \\Rightarrow \\quad ${factoredTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #795548; font-weight: bold; font-size: 0.9em;">[인수분해 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); overflow-x: auto;">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 인수분해된 결과를 수식 입력창에 적용하시겠습니까?")) {
                let newPrefix = leftSide ? `${leftSide} = ` : "";
                document.getElementById('formulaInput').value = newPrefix + finalFactored;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("인수분해하지 못했습니다. (상세: " + err.message + ")");
    }
}

function partialFractionFormula() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 부분분수로 분해할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 부분분수 분해를 진행할까요?`, "x");
    if (!targetVar) return;

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let partFraced = nerdamer(`partfrac(${rightSide}, ${targetVar})`).toString();
        let originalTex = nerdamer(rightSide).toTeX();
        let partFracedTex = nerdamer(partFraced).toTeX();

        let latexStr = leftSide ? `${leftSide} = ${partFracedTex}` : `${originalTex} \\quad \\Rightarrow \\quad ${partFracedTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #17a2b8; font-weight: bold; font-size: 0.9em;">[부분분수 분해 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 부분분수 분해 결과를 수식 입력창에 적용하시겠습니까?")) {
                let newPrefix = leftSide ? `${leftSide} = ` : "";
                document.getElementById('formulaInput').value = newPrefix + partFraced;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("부분분수 분해에 실패했습니다. (상세: " + err.message + ")");
    }
}

function calculateLimit() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 극한을 구할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 극한을 구할까요?`, "x");
    if (!targetVar) return;

    let targetPoint = prompt("변수가 어떤 값으로 가까워지나요? (무한대는 'infinity' 또는 'inf')", "0");
    if (targetPoint === null || targetPoint === "") return;

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let limitResult = nerdamer(`limit(${rightSide}, ${targetVar}, ${targetPoint})`).toString();
        let originalTex = nerdamer(rightSide).toTeX();
        let resultTex = nerdamer(limitResult).toTeX();
        let pointTex = (targetPoint.toLowerCase() === 'infinity' || targetPoint.toLowerCase() === 'inf') ? '\\infty' : nerdamer(targetPoint).toTeX();

        let latexStr = leftSide
            ? `\\lim_{${targetVar} \\to ${pointTex}} ${leftSide} = \\lim_{${targetVar} \\to ${pointTex}} \\left( ${originalTex} \\right) = ${resultTex}`
            : `\\lim_{${targetVar} \\to ${pointTex}} \\left( ${originalTex} \\right) = ${resultTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #607d8b; font-weight: bold; font-size: 0.9em;">[극한 계산 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05);">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 극한값을 수식 입력창에 적용하시겠습니까?")) {
                let newPrefix = leftSide ? `lim_${leftSide} = ` : "";
                document.getElementById('formulaInput').value = newPrefix + limitResult;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("극한값을 계산하지 못했습니다. (상세: " + err.message + ")");
    }
}

function calculateTaylorSeries() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 전개할 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    let targetVar = prompt(`'${targetEquation}'\n어떤 변수에 대해 테일러 급수를 전개할까요?`, "x");
    if (!targetVar) return;

    let center = prompt("어떤 점(a)을 중심으로 전개할까요?", "0");
    if (center === null || center === "") return;

    let orderStr = prompt("몇 차(Order)까지 전개할까요?", "3");
    let order = parseInt(orderStr);
    if (isNaN(order) || order < 0) return;

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let poly = "0"; let currExpr = rightSide; let factorial = 1;
        for (let i = 0; i <= order; i++) {
            if (i > 0) { factorial *= i; currExpr = nerdamer(`diff(${currExpr}, ${targetVar})`).text(); }
            let coef = nerdamer(currExpr, { [targetVar]: center }).text();
            if (coef !== "0") {
                poly += ` + ((${coef}) / ${factorial}) * (${targetVar} - (${center}))^${i}`;
            }
        }

        let resultExpr = nerdamer(poly).toString();
        let resultTex = nerdamer(resultExpr).toTeX();
        let centerTex = nerdamer(center).toTeX();

        let prefix = leftSide ? leftSide + " \\approx " : "";
        let latexStr = `${prefix} ${resultTex} \\quad (a=${centerTex})`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #3f51b5; font-weight: bold; font-size: 0.9em;">[테일러 급수 (${order}차 근사) 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); overflow-x: auto;">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });

        setTimeout(() => {
            if (confirm("이 근사 다항식을 수식 입력창에 적용하시겠습니까?")) {
                let newPrefix = leftSide ? `${leftSide}_approx = ` : "";
                document.getElementById('formulaInput').value = newPrefix + resultExpr;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("테일러 급수 전개 중 오류가 발생했습니다. (상세: " + err.message + ")");
    }
}

function calculateLaplace() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 라플라스 변환할 시간 함수를 입력하세요. (예: sin(t))");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let result = nerdamer(`laplace(${rightSide}, t, s)`).toString();
        let originalTex = nerdamer(rightSide).toTeX();
        let resultTex = nerdamer(result).toTeX();

        let latexStr = leftSide ? `\\mathcal{L}\\{${leftSide}\\} = \\mathcal{L}\\{${originalTex}\\} = ${resultTex}` : `\\mathcal{L}\\{${originalTex}\\} = ${resultTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #009688; font-weight: bold; font-size: 0.9em;">[라플라스 변환 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); overflow-x: auto;">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });
    } catch (err) {
        alert("라플라스 변환에 실패했습니다. (상세: " + err.message + ")");
    }
}

function calculateInverseLaplace() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 역변환할 주파수 공간(s)의 수식을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let result = nerdamer(`ilt(${rightSide}, s, t)`).toString();
        let originalTex = nerdamer(rightSide).toTeX();
        let resultTex = nerdamer(result).toTeX();

        let latexStr = leftSide ? `\\mathcal{L}^{-1}\\{${leftSide}\\} = \\mathcal{L}^{-1}\\{${originalTex}\\} = ${resultTex}` : `\\mathcal{L}^{-1}\\{${originalTex}\\} = ${resultTex}`;

        const displayDiv = document.getElementById('prettyFormula');
        displayDiv.style.flexDirection = 'column';
        displayDiv.innerHTML = `
            <div style="margin-bottom: 8px; color: #00796b; font-weight: bold; font-size: 0.9em;">[역 라플라스 변환 결과]</div>
            <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); overflow-x: auto;">
                \\( ${latexStr} \\)
            </div>
        `;
        MathJax.typesetPromise([displayDiv]).catch(function (err) { });
    } catch (err) {
        alert("역 라플라스 변환에 실패했습니다. (상세: " + err.message + ")");
    }
}

// 💡 [개선안 3] 현재 활성화된 세션 객체를 JSON 파일로 변환하여 다운로드
function exportSession() {
    const session = sessionManager.getActiveSession();
    if (!session) return;

    // 1. 다운로드 직전, 화면에 입력된 최신 값들을 객체에 확실히 동기화
    saveCurrentSessionInputs();

    // 2. 세션 객체를 예쁜 형태의 JSON 문자열로 직렬화
    const dataStr = JSON.stringify(session, null, 2);

    // 3. 텍스트 데이터를 Blob(파일 객체)으로 변환
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    // 4. 가상의 a 태그를 만들어 클릭 이벤트를 발생시킴 (자동 다운로드)
    const a = document.createElement('a');
    a.href = url;
    // 확장자는 자유롭게 지정 가능합니다. 전용 확장자인 .calclink를 사용합니다.
    a.download = `${session.name}_backup.calclink`;
    document.body.appendChild(a);
    a.click();

    // 5. 메모리 정리
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// 💡 [개선안 3] 저장된 JSON 파일을 읽어 새로운 세션(문서 탭)으로 띄우기
function importSession(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            // 1. 파일에서 텍스트를 읽어 JSON 객체로 파싱
            const parsedData = JSON.parse(e.target.result);

            // 2. 충돌 방지를 위해 새로운 세션 ID와 껍데기를 먼저 생성
            const newId = sessionManager.nextId++;
            let newSession = new CalcSession(newId, parsedData.name || "복구된 문서");

            // 3. 불러온 데이터를 새 세션 객체에 덮어쓰기 (Object.assign 활용)
            Object.assign(newSession, parsedData);

            // 4. ID는 새로 발급받은 것을 유지해야 탭 전환 오류가 발생하지 않음
            newSession.id = newId;

            // 5. 매니저에 새 문서를 등록하고 즉시 해당 문서로 화면 전환
            sessionManager.sessions.push(newSession);
            sessionManager.switchSession(newId);

            alert(`'${newSession.name}' 문서를 성공적으로 복원했습니다!`);
        } catch (err) {
            alert("파일을 읽는 중 오류가 발생했습니다. 손상되었거나 올바른 .calclink 파일이 아닙니다.");
        }

        // 같은 파일을 연달아 불러올 수 있도록 input 값 초기화
        event.target.value = "";
    };

    // 파일을 텍스트 형식으로 읽어들이기 시작
    reader.readAsText(file);
}

// 💡 카테고리별 기능 매핑 데이터
const mathCategories = {
    algebra: [
        { id: 'solve', name: '🎯 방정식 풀기 (Solve)' },
        { id: 'expand', name: '💥 괄호 전개 (Expand)' },
        { id: 'factor', name: '📦 인수분해 (Factor)' },
        { id: 'partfrac', name: '➗ 부분분수 분해' }
    ],
    calculus: [
        { id: 'derivative', name: 'dx 미분하기 (Derivative)' },
        { id: 'integral', name: '∫ 부정적분 (Indefinite Integral)' },
        { id: 'def_integral', name: '∫ 정적분 계산 (Definite Integral)' },
        { id: 'limit', name: '➡️ 극한 구하기 (Limit)' },
        { id: 'taylor', name: '🌊 테일러 급수 (Taylor Series)' },
        { id: 'laplace', name: 'ℒ 라플라스 변환 (Laplace)' },
        { id: 'inv_laplace', name: 'ℒ⁻¹ 역 라플라스 변환 (ILT)' }
    ],
    matrix_stat: [
        { id: 'det', name: '🧮 행렬식 (Determinant)' },
        { id: 'inv', name: '🔄 역행렬 (Inverse Matrix)' },
        { id: 'trans', name: '🔀 전치 행렬 (Transpose)' },
        { id: 'eigen', name: '⚡ 고유값 및 고유벡터 (Eigen)' }
    ],
    it_discrete: [
        { id: 'bool_table', name: '📊 논리식 진리표 및 간소화 (SOP)' },
        { id: 'mod_congruence', name: '🔑 기호적 합동식 풀이 (ax ≡ b mod m)' },
        { id: 'bitwise_base', name: '💻 진법 변환 및 비트 연산 (Bitwise)' }
    ]
};

// 페이지 로드 시 초기 탭(대수) 세팅
window.addEventListener('DOMContentLoaded', () => {
    changeMathCategory('algebra');
});

// 서브 탭 전환 및 드롭다운 메뉴 업데이트 함수
function changeMathCategory(categoryKey, btnElement = null) {
    if (btnElement) {
        document.querySelectorAll('.sub-tab-btn').forEach(btn => btn.classList.remove('active'));
        btnElement.classList.add('active');
    } else {
        const firstBtn = document.querySelector('.sub-tab-btn');
        if (firstBtn) firstBtn.classList.add('active');
    }

    const selectEl = document.getElementById('mathOperationSelect');
    const options = mathCategories[categoryKey];
    
    if (selectEl && options) {
        selectEl.innerHTML = options.map(opt => 
            `<option value="${opt.id}">${opt.name}</option>`
        ).join('');
    }
}

// 통합 실행 버튼 라우터
function executeMathOperation() {
    const selectEl = document.getElementById('mathOperationSelect');
    if (!selectEl) return;
    
    const op = selectEl.value;
    
    switch(op) {
        case 'solve': solveEquation(); break;
        case 'expand': expandFormula(); break;
        case 'factor': factorFormula(); break;
        case 'partfrac': partialFractionFormula(); break;
        case 'derivative': deriveFormula(); break;
        case 'integral': calculateIndefiniteIntegration(); break;
        case 'def_integral': calculateIntegration(); break;
        case 'limit': calculateLimit(); break;
        case 'taylor': calculateTaylorSeries(); break;
        case 'laplace': calculateLaplace(); break;
        case 'inv_laplace': calculateInverseLaplace(); break;
        case 'det': calculateDeterminant(); break;
        case 'inv': calculateInverseMatrix(); break;
        case 'trans': calculateTranspose(); break;
        case 'eigen': calculateEigen(); break;
        case 'bool_table': generateBooleanTruthTable(); break;
        case 'mod_congruence': solveModularCongruence(); break;
        case 'bitwise_base': calculateBaseBitwise(); break;
        case 'ready': alert("추가 기능은 곧 업데이트될 예정입니다."); break;
        default: alert("알 수 없는 연산입니다.");
    }
}

// 💡 [행렬 헬퍼] 사용자의 [[a,b],[c,d]] 입력을 Nerdamer 전용 matrix([a,b],[c,d]) 문법으로 변환
function preprocessMatrixInput(expr) {
    let cleaned = expr.trim();
    if (cleaned.startsWith('[[') && cleaned.endsWith(']]')) {
        cleaned = 'matrix(' + cleaned.substring(1, cleaned.length - 1) + ')';
    }
    return cleaned;
}

// 🧮 1. 행렬식 (Determinant) 계산 함수
function calculateDeterminant() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 행렬을 입력하세요.\n(예: [[a, b], [c, d]])");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let matExpr = preprocessMatrixInput(rightSide);
        let result = nerdamer(`determinant(${matExpr})`).toString();
        
        let originalTex = nerdamer(matExpr).toTeX();
        let resultTex = nerdamer(result).toTeX();

        let latexStr = leftSide 
            ? `\\det(${leftSide}) = \\det\\left(${originalTex}\\right) = ${resultTex}` 
            : `\\det\\left(${originalTex}\\right) = ${resultTex}`;

        displayAdvancedResult(latexStr, "[행렬식(Determinant) 결과]", "#ff9800");
    } catch (err) {
        alert("행렬식을 계산할 수 없습니다. 정방행렬(n x n)인지, 문법이 맞는지 확인해주세요.\n(상세: " + err.message + ")");
    }
}

// 🔄 2. 역행렬 (Inverse Matrix) 계산 함수
function calculateInverseMatrix() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 행렬을 입력하세요.\n(예: [[a, b], [c, d]])");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let matExpr = preprocessMatrixInput(rightSide);
        let result = nerdamer(`invert(${matExpr})`).toString();
        
        let originalTex = nerdamer(matExpr).toTeX();
        let resultTex = nerdamer(result).toTeX();

        let latexStr = leftSide 
            ? `${leftSide}^{-1} = ${resultTex}` 
            : `\\left(${originalTex}\\right)^{-1} = ${resultTex}`;

        displayAdvancedResult(latexStr, "[역행렬(Inverse) 결과]", "#e91e63");

        setTimeout(() => {
            if (confirm("이 역행렬을 새로운 변수로 등록하여 다음 연산에 활용하시겠습니까?")) {
                let newVarName = leftSide ? `${leftSide}_inv` : "Mat_inv";
                let currentFormula = document.getElementById('formulaInput').value.trim();
                let newFormulaLine = `\n${newVarName} = ${result}`;
                document.getElementById('formulaInput').value = currentFormula + newFormulaLine;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("역행렬을 구할 수 없습니다. (행렬식이 0이거나 정방행렬이 아닐 수 있습니다.)\n(상세: " + err.message + ")");
    }
}

// 🔀 3. 전치 행렬 (Transpose) 계산 함수
function calculateTranspose() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 전치할 행렬을 입력하세요.");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        let matExpr = preprocessMatrixInput(rightSide);
        let result = nerdamer(`transpose(${matExpr})`).toString();
        
        let originalTex = nerdamer(matExpr).toTeX();
        let resultTex = nerdamer(result).toTeX();

        let latexStr = leftSide 
            ? `${leftSide}^{T} = ${resultTex}` 
            : `\\left(${originalTex}\\right)^{T} = ${resultTex}`;

        displayAdvancedResult(latexStr, "[전치 행렬(Transpose) 결과]", "#007bff");

        setTimeout(() => {
            if (confirm("이 전치 행렬을 새로운 변수로 등록하여 다음 연산에 활용하시겠습니까?")) {
                let newVarName = leftSide ? `${leftSide}_T` : "Mat_T";
                let currentFormula = document.getElementById('formulaInput').value.trim();
                let newFormulaLine = `\n${newVarName} = ${result}`;
                document.getElementById('formulaInput').value = currentFormula + newFormulaLine;
                renderMath();
            }
        }, 300);
    } catch (err) {
        alert("전치 행렬 변환에 실패했습니다.\n(상세: " + err.message + ")");
    }
}

// ⚡ 4. 고유값 및 고유벡터 (Eigenvalues & Eigenvectors) - 수치 연산 전용
function calculateEigen() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 숫자형 행렬을 입력하세요.\n(예: [[4, -2], [1, 1]])");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetEquation = lines[lines.length - 1];

    try {
        let parts = targetEquation.split('=');
        let leftSide = parts.length > 1 ? parts[0].trim() : '';
        let rightSide = parts.length > 1 ? parts[1].trim() : targetEquation;

        // 고유값은 Math.js의 eigs 함수를 활용하므로, 문자가 포함된 수식은 불가능합니다.
        let evaluatedMat = math.evaluate(rightSide);
        let eigenResult = math.eigs(evaluatedMat);
        
        // 결과값을 TeX 문자열로 변환 (소수점 5자리 제한)
        let valTex = math.parse(math.format(eigenResult.values, {precision: 5})).toTex();
        let vecTex = math.parse(math.format(eigenResult.vectors, {precision: 5})).toTex();
        let origTex = math.parse(math.format(evaluatedMat, {precision: 5})).toTex();

        let latexStr = `
            \\text{Matrix } ${leftSide ? leftSide : 'A'} = ${origTex} \\\\ 
            \\text{Eigenvalues } (\\lambda) = ${valTex} \\\\ 
            \\text{Eigenvectors } (v) = ${vecTex}
        `;

        displayAdvancedResult(latexStr, "[고유값 및 고유벡터 도출 결과 (수치 연산)]", "#28a745");
    } catch (err) {
        alert("고유값 계산 실패.\n기호(문자)가 포함되지 않은 숫자로만 구성된 정방행렬인지 확인하세요.\n(상세: " + err.message + ")");
    }
}

// 💡 렌더링 중복 코드를 줄여주는 결과 출력 헬퍼 함수
function displayAdvancedResult(latexStr, title, colorCode) {
    const displayDiv = document.getElementById('prettyFormula');
    displayDiv.style.flexDirection = 'column';
    displayDiv.innerHTML = `
        <div style="margin-bottom: 8px; color: ${colorCode}; font-weight: bold; font-size: 0.9em;">${title}</div>
        <div style="font-size: 1.3em; padding: 10px; background: #fff; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); overflow-x: auto;">
            \\( ${latexStr} \\)
        </div>
    `;
    MathJax.typesetPromise([displayDiv]).catch(function (err) {});
}

// 💡 [추가] 행렬 편집기의 데이터를 1번 탭 수식 입력창에 직접 삽입하는 함수
function insertMatrixToFormula() {
    const rows = parseInt(document.getElementById('matRow').value);
    const cols = parseInt(document.getElementById('matCol').value);
    
    let matrixArr = [];
    for (let i = 0; i < rows; i++) {
        let rowArr = [];
        for (let j = 0; j < cols; j++) {
            // 셀이 비어있으면 0으로 처리하되, 사용자가 'a', 'b' 등 문자를 넣어도 그대로 가져옴
            let cellVal = document.getElementById(`matCell_${i}_${j}`).value.trim() || "0";
            rowArr.push(cellVal);
        }
        matrixArr.push(`[${rowArr.join(", ")}]`);
    }
    
    let matrixStr = `[${matrixArr.join(", ")}]`;
    
    // 1번 탭으로 이동 후, 커서 위치에 텍스트 삽입 (기존 insertText 함수 재활용)
    switchTab('formulaTab');
    insertText(matrixStr, 0);
}

// 📊 1. 논리식 진리표 생성 및 복잡한 논리 구조 시각화
function generateBooleanTruthTable() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("먼저 논리식을 입력하세요.\n(예: A & (B | !A) 또는 A and (B xor C))");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let targetExpr = lines[lines.length - 1];

    // Math.js가 인식할 수 있도록 표준 논리 연산자로 기호 치환
    let normalized = targetExpr
        .replace(/&/g, ' and ')
        .replace(/\|/g, ' or ')
        .replace(/!|~/g, ' not ')
        .replace(/\^/g, ' xor ');

    // 변수 추출 (알파벳 단어 추출 후 예약어 제외)
    let tokens = normalized.match(/[a-zA-Z]+/g) || [];
    let keywords = ['and', 'or', 'not', 'xor', 'true', 'false'];
    let vars = [...new Set(tokens.filter(t => !keywords.includes(t.toLowerCase())))].sort();

    if (vars.length === 0) return alert("해석할 논리 변수(예: A, B)가 식에 포함되어 있지 않습니다.");
    if (vars.length > 4) return alert("연산량 조절을 위해 변수는 최대 4개까지만 지원합니다.");

    try {
        let rowsCount = Math.pow(2, vars.length);
        let tableHeaderCols = vars.map(v => v).join(' & ') + ' & \\text{Output}';
        let tableRows = [];

        // 진리표 조합 생성 루프
        for (let i = 0; i < rowsCount; i++) {
            let scope = {};
            let rowVals = [];
            
            vars.forEach((v, idx) => {
                // 비트 연산으로 상위 비트부터 true/false 배정
                let bit = (i >> (vars.length - 1 - idx)) & 1;
                scope[v] = bit === 1;
                rowVals.push(bit); // 시각적으로 1과 0으로 표현
            });

            // 해당 조합으로 식 평가
            let evalResult = math.evaluate(normalized, scope);
            let outBit = evalResult ? 1 : 0;
            
            tableRows.push(rowVals.join(' & ') + ` & \\mathbf{${outBit}}`);
        }

        // LaTeX array 환경으로 진리표 구성
        let alignStyle = vars.map(() => 'c').join('') + '|c';
        let latexStr = `
            \\begin{array}{${alignStyle}} 
            ${tableHeaderCols} \\\\ \\hline 
            ${tableRows.join(' \\\\ ')} 
            \\end{array}
        `;

        displayAdvancedResult(latexStr, `[ '${targetExpr}' 에 대한 진리표(Truth Table) ]`, "#607d8b");

        setTimeout(() => {
            if (confirm("이 논리식을 다음 연산에 활용할 수 있도록 수식 탭에 깔끔하게 정리해 둘까요?")) {
                document.getElementById('formulaInput').value = formulaText + `\n# Logic_Expr = ${targetExpr}`;
                renderMath();
            }
        }, 300);

    } catch (err) {
        alert("논리식 분석 실패. 연산자 가이드(&, |, !, xor)를 확인해 주세요.\n(상세: " + err.message + ")");
    }
}

// 🔑 2. 암호학용 기호적 선형 합동식 풀이 (Linear Congruence Solver)
function solveModularCongruence() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("방정식 형태의 합동식을 입력하세요.\n(입력 예시: 3x = 2 mod 5)");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let target = lines[lines.length - 1];

    // 정규식을 활용하여 ax = b mod m 구조 파싱
    let match = target.match(/^\s*(-?\d*)\s*\*?\s*([a-zA-Z])\s*(?:==|=)\s*(-?\d+)\s*(?:mod|\(mod\))\s*(-?\d+)\s*$/i);
    if (!match) return alert("올바른 합동식 형식이 아닙니다.\n형식 예시: '3x = 2 mod 5' 또는 '1a = 3 mod 7'");

    let a = parseInt(match[1] || "1");
    let varName = match[2];
    let b = parseInt(match[3]);
    let m = parseInt(match[4]);

    // 확장 유클리드 호제법 (Extended Euclidean Algorithm) 내장 구현
    function extendedGCD(a, b) {
        let x0 = 1, y0 = 0, x1 = 0, y1 = 1;
        while (b !== 0) {
            let q = Math.floor(a / b);
            let r = a % b;
            a = b; b = r;
            let x2 = x0 - q * x1;
            let y2 = y0 - q * y1;
            x0 = x1; x1 = x2;
            y0 = y1; y1 = y2;
        }
        return { g: a, x: x0, y: y0 };
    }

    let { g, x: invX } = extendedGCD(a, m);

    if (b % g !== 0) {
        let latexStr = `${a}${varName} \\equiv ${b} \\pmod{${m}} \\quad \\Rightarrow \\quad \\text{해 없음 (No Solution)}`;
        displayAdvancedResult(latexStr, "[선형 합동식 해 도출 결과]", "#dc3545");
        return;
    }

    // 약분을 통한 유일해 기저 산출
    let a_prime = a / g;
    let b_prime = b / g;
    let m_prime = m / g;

    let { x: pureInv } = extendedGCD(a_prime, m_prime);
    let x0 = (b_prime * pureInv) % m_prime;
    if (x0 < 0) x0 += m_prime; // 음수 나머지 보정

    // 모든 해 집합 구성 (g의 개수만큼 해가 존재함)
    let allSolutions = [];
    for (let k = 0; k < g; k++) {
        allSolutions.push(x0 + k * m_prime);
    }

    let latexStr = `
        ${a}${varName} \\equiv ${b} \\pmod{${m}} \\\\
        \\gcd(${a}, ${m}) = ${g} \\text{이므로, } ${g}\\text{개의 합동명제 해 존재} \\\\
        \\Rightarrow ${varName} \\equiv ${x0} \\pmod{${m_prime}} \\\\
        \\text{주요 해 공간: } ${varName} \\in \\{${allSolutions.join(', ')}\\}
    `;

    displayAdvancedResult(latexStr, "[선형 합동식 해 도출 결과]", "#9c27b0");

    setTimeout(() => {
        if (confirm(`대표 해인 '${varName} = ${x0}' 값을 수식 정의 창에 대입할까요?`)) {
            document.getElementById('formulaInput').value = formulaText + `\n${varName} = ${x0}`;
            renderMath();
        }
    }, 300);
}

// 💻 3. 개발자용 진법 인터레이스 평가 및 멀티포맷 비트 연산
function calculateBaseBitwise() {
    let formulaText = document.getElementById('formulaInput').value.trim();
    if (!formulaText) return alert("비트 연산식을 입력하세요.\n(예: 0x0F & 0b1010 또는 (1 << 4) | 0o12)");

    let lines = formulaText.split(/\n|;/).map(l => l.trim()).filter(l => l);
    let target = lines[lines.length - 1];

    // 자바스크립트 V8 엔진이 지원하는 안전한 비트 토큰 필터링 처리
    let sanitized = target.replace(/[^0-9a-fA-FxXbBoO&\s|~^<>()+\-*/]/g, '');

    try {
        // 안전한 스코프 샌드박스 내부 평가 실행
        let evalResult = new Function(`return (${sanitized})`)();
        
        if (typeof evalResult !== 'number' || isNaN(evalResult)) {
            throw new Error("결과가 올바른 정수형 데이터가 아닙니다.");
        }

        // 각 진법 레이아웃 문자열 추출
        let decStr = evalResult.toString(10);
        let hexStr = '0x' + evalResult.toString(16).toUpperCase();
        let binStr = '0b' + evalResult.toString(2);
        let octStr = '0o' + evalResult.toString(8);

        let latexStr = `
            \\begin{array}{l}
            \\text{Input: } \\text{${target}} \\\\
            \\hline
            \\text{DEC : } ${decStr} \\\\
            \\text{HEX : } \\text{${hexStr}} \\\\
            \\text{BIN : } \\text{${binStr}} \\\\
            \\text{OCT : } \\text{${octStr}}
            \\end{array}
        `;

        displayAdvancedResult(latexStr, "[멀티 진법 비트 연산 결과]", "#28a745");

        setTimeout(() => {
            if (confirm(`연산 결과인 10진수 '${decStr}'를 새로운 상수 변수(bit_res)로 등록하시겠습니까?`)) {
                document.getElementById('formulaInput').value = formulaText + `\nbit_res = ${decStr}`;
                renderMath();
            }
        }, 300);

    } catch (err) {
        alert("비트 연산식을 해석할 수 없습니다. 진법 접두사(0x, 0b, 0o)와 비트 연산자(&, |, ^, ~, <<, >>)를 확인하세요.");
    }
}

// 💡 [추가] Shift 상태 토글 핸들러
function toggleShift() {
    const keypad = document.getElementById('keypadContainer');
    const shiftBtn = document.getElementById('shiftBtn');
    if (!keypad || !shiftBtn) return;

    keypad.classList.toggle('shift-active');
    
    // Shift가 켜지면 상큼한 초록색으로 포인트를 주어 인지시킴
    if (keypad.classList.contains('shift-active')) {
        shiftBtn.style.backgroundColor = "#2ecc71";
        shiftBtn.style.color = "#fff";
    } else {
        shiftBtn.style.backgroundColor = "";
        shiftBtn.style.color = "";
    }
}

// 💡 [추가] Shift 연동형 버튼 통합 처리기
function handleKeypadPress(btn) {
    const keypad = document.getElementById('keypadContainer');
    if (!keypad) return;

    const isShiftActive = keypad.classList.contains('shift-active');
    
    // 상태에 따라 데이터 속성값 동적 추출
    const targetText = isShiftActive ? btn.getAttribute('data-secondary') : btn.getAttribute('data-primary');
    const targetOffset = parseInt(isShiftActive ? btn.getAttribute('data-secondary-offset') : btn.getAttribute('data-primary-offset')) || 0;
    
    if (targetText) {
        insertText(targetText, targetOffset);
    }
    
    // 💥 중요: 입력이 완료되면 Shift 상태를 자동으로 해제 (공학용 계산기 표준 규격)
    if (isShiftActive) {
        toggleShift();
    }
}

// 💡 [추가] 가상 키패드 전용 지우기(Backspace) 함수
function backspaceFormula() {
    if (!activeInput) activeInput = document.getElementById('formulaInput');
    const start = activeInput.selectionStart || 0;
    const end = activeInput.selectionEnd || 0;
    const currentValue = activeInput.value || "";
    
    if (start === 0 && end === 0) return; // 지울 게 없음
    
    if (start === end) {
        // 커서 바로 앞 글자 단일 삭제
        activeInput.value = currentValue.substring(0, start - 1) + currentValue.substring(end);
        const newPos = start - 1;
        activeInput.focus();
        activeInput.setSelectionRange(newPos, newPos);
    } else {
        // 드래그 선택 영역 블록 삭제
        activeInput.value = currentValue.substring(0, start) + currentValue.substring(end);
        activeInput.focus();
        activeInput.setSelectionRange(start, start);
    }
    
    // 메인 수식 입력창일 경우에만 미리보기 실시간 리렌더링
    if (activeInput.id === 'formulaInput') renderMath();
}