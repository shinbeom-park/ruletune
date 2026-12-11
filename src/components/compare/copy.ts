const INPUT_GUIDE =
  "ChatGPT 앱에서 설정 → 개인 맞춤 설정 → 사용자 지정 지침 → ChatGPT 행 편집을 눌러 지금 쓰는 지침을 복사해 붙여 넣으세요.";

export const SURVEY_QUESTION =
  "이 서비스가 어느 지침을 쓸지 결정하는 데 얼마나 도움이 됐나요?";

export const STAR_LABEL = [
  "",
  "전혀 도움 안 됨",
  "거의 도움 안 됨",
  "보통이에요",
  "도움이 됨",
  "매우 도움 됨",
] as const;

export const STAR_HELP = "별점을 고르면 제출할 수 있어요.";

const APPLY_STEPS = [
  "설정",
  "개인 맞춤 설정",
  "사용자 지정 지침",
  "ChatGPT 행 편집",
] as const;

const CLAUDE_INPUT_GUIDE =
  "Claude 앱 왼쪽 아래 이니셜을 눌러 설정 → 당신의 Claude → 지침(이전 메뉴: 계정 → Claude를 위한 지침)에서 지금 쓰는 지침을 복사해 붙여 넣으세요.";

const CLAUDE_APPLY_STEPS = [
  "왼쪽 아래 이니셜",
  "설정",
  "당신의 Claude",
  "지침",
] as const;

export const TARGET_PICKER_LABEL = "어디에 쓰는 지침인가요?";

const CODEX_INPUT_GUIDE =
  "프로젝트 폴더의 AGENTS.md(또는 내 컴퓨터 전체에 쓰는 ~/.codex/AGENTS.md) 내용을 그대로 복사해 붙여 넣으세요. 명령어와 파일 경로는 바꾸지 않고 지켜요.";

// 같은 폴더에 AGENTS.override.md가 있으면 Codex는 AGENTS.md 대신 그 파일을 읽는다(Codex 소스 agents_md.rs).
const CODEX_APPLY_STEPS = [
  "지금 AGENTS.md를 AGENTS.old.md로 백업",
  "새 지침으로 AGENTS.md 내용 바꾸기 (같은 폴더에 AGENTS.override.md가 있으면 그 파일을 바꾸기)",
  "새 세션에서 평소 하던 작업 하나 맡겨 보기",
] as const;

const CLAUDE_CODE_INPUT_GUIDE =
  "프로젝트 폴더의 CLAUDE.md(또는 내 컴퓨터 전체에 쓰는 ~/.claude/CLAUDE.md) 내용을 그대로 복사해 붙여 넣으세요. CLAUDE.md 없이 AGENTS.md만 쓰고 있다면 AGENTS.md를 붙여 넣으세요. 명령어와 파일 경로는 바꾸지 않고 지켜요.";

// /context all의 Memory files 목록으로 읽힌 파일을 확인한다(Claude Code 메모리 문서).
const CLAUDE_CODE_APPLY_STEPS = [
  "지금 CLAUDE.md를 CLAUDE.old.md로 백업",
  "새 지침으로 CLAUDE.md 내용 바꾸기",
  "새 세션에서 /context all 을 입력해 Memory files에 CLAUDE.md가 보이는지 확인",
] as const;

const CODEX_PERSONAL_INPUT_GUIDE =
  "ChatGPT 앱에서 설정 → 개인 맞춤 설정 → 사용자 지정 지침 → Codex 행 편집을 눌러 지금 쓰는 지침을 복사해 붙여 넣으세요. 같은 화면의 AGENTS.md 행(내 컴퓨터 전체에 쓰는 ~/.codex/AGENTS.md)에 적어 둔 개인 지침도 여기에 붙여 넣으면 돼요.";

const CODEX_PERSONAL_APPLY_STEPS = [
  "설정",
  "개인 맞춤 설정",
  "사용자 지정 지침",
  "Codex 행 편집",
] as const;

// 설정 화면의 「개인 지침」이 ~/.claude/CLAUDE.md를 고친다는 것은 문서에 적혀 있지 않아 확인이 필요하다.
const CLAUDE_CODE_PERSONAL_INPUT_GUIDE =
  "Claude 앱에서 설정 → Code → 개인 지침 편집을 눌러 지금 쓰는 지침을 복사해 붙여 넣으세요. 터미널에서 쓴다면 모든 프로젝트에 적용되는 ~/.claude/CLAUDE.md 파일의 내용이에요.";

const CLAUDE_CODE_PERSONAL_APPLY_STEPS = [
  "설정",
  "Code",
  "개인 지침 편집",
] as const;

/** 비교 화면에서 고른 서비스마다 바뀌는 안내 문구. 적은 순서대로 버튼이 놓인다. */
export const TARGET_COPY = {
  chatgpt: {
    label: "ChatGPT",
    service: "ChatGPT",
    placeholder: "ChatGPT 맞춤 지침 붙여 넣기",
    inputGuide: INPUT_GUIDE,
    applySummary: "ChatGPT에 적용하는 방법",
    applySteps: APPLY_STEPS,
  },
  codex_personal: {
    label: "Codex",
    service: "Codex",
    placeholder: "Codex 맞춤 지침 붙여 넣기",
    inputGuide: CODEX_PERSONAL_INPUT_GUIDE,
    applySummary: "Codex 맞춤 지침에 적용하는 방법",
    applySteps: CODEX_PERSONAL_APPLY_STEPS,
  },
  claude: {
    label: "Claude",
    service: "Claude",
    placeholder: "Claude 지침 붙여 넣기",
    inputGuide: CLAUDE_INPUT_GUIDE,
    applySummary: "Claude에 적용하는 방법",
    applySteps: CLAUDE_APPLY_STEPS,
  },
  claude_code_personal: {
    label: "Claude Code",
    service: "Claude Code",
    placeholder: "Claude Code 개인 지침 붙여 넣기",
    inputGuide: CLAUDE_CODE_PERSONAL_INPUT_GUIDE,
    applySummary: "Claude Code 개인 지침에 적용하는 방법",
    applySteps: CLAUDE_CODE_PERSONAL_APPLY_STEPS,
  },
  codex: {
    label: "AGENTS.md",
    service: "Codex",
    placeholder: "AGENTS.md 내용 붙여 넣기",
    inputGuide: CODEX_INPUT_GUIDE,
    applySummary: "AGENTS.md에 적용하는 방법",
    applySteps: CODEX_APPLY_STEPS,
  },
  claude_code: {
    label: "CLAUDE.md",
    service: "Claude Code",
    placeholder: "CLAUDE.md 내용 붙여 넣기",
    inputGuide: CLAUDE_CODE_INPUT_GUIDE,
    applySummary: "CLAUDE.md에 적용하는 방법",
    applySteps: CLAUDE_CODE_APPLY_STEPS,
  },
} as const;

// 엔진이 질문을 만들지 못했을 때 쓰는 예시 질문. src/lib/compare/questions.ts 목록에서 골랐다.
export const COMPARE_QUESTIONS = [
  "이번 주말 부산 1박 2일 코스 좀 짜 줘",
  "냉장고에 계란이랑 두부 있는데 저녁 뭐 해 먹지?",
  "친구 생일 선물 3만 원대로 뭐가 좋을까?",
  "아침에 일찍 일어나는 꿀팁 알려 줘",
] as const;
