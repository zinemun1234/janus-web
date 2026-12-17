import "./chat.css";
import ChatGPTWorkbench from "../../components/chat/ChatGPTWorkbench";

export const metadata = {
  title: "JANUS Chat — AI Chatbot",
  description: "ChatGPT 스타일 풀스크린 챗봇 — JANUS-42M α 정렬 붕괴 실험 + Gemini API 멀티턴 대화 지원",
};

export default function ChatPage() {
  return <ChatGPTWorkbench />;
}
