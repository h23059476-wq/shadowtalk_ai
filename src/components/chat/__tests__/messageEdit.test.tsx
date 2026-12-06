/**
 * Inline message-editing tests (fix: "Edit" button on /chatbot did nothing).
 *
 * Previously the Edit button called onEdit(index, message.content) directly —
 * the handler re-saved the identical text, so no editor ever appeared and the
 * click looked dead. The bubble now owns an inline editor: Edit opens a
 * textarea pre-filled with the message, Save/Enter commit through onEdit
 * (state update + persistence live in ChatbotPage.handleEditMessage),
 * Cancel/Escape discard, and no-op saves (empty or unchanged text) never
 * fire onEdit.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// MessageBubble consumes useUserReferralCode → AuthProvider context —
// same stub pattern as mobileResponsive.test.tsx.
vi.mock("@/components/AuthProvider", async () => {
  const React = await import("react");
  return {
    AuthProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    useAuth: () => ({
      user: null,
      session: null,
      loading: false,
      isOffline: false,
      isAnonymous: true,
      userPlan: "free",
      subscribed: false,
      subscriptionEnd: null,
      signOut: vi.fn(),
      checkSubscription: vi.fn(),
    }),
  };
});

import { MessageBubble } from "../MessageBubble";

afterEach(cleanup);

function renderUserBubble() {
  const onEdit = vi.fn();
  const message = {
    id: "u1",
    type: "user" as const,
    content: "hey",
    timestamp: new Date("2026-12-09T19:01:00Z"),
  };
  const utils = render(
    <MemoryRouter>
      <MessageBubble
        message={message}
        index={3}
        isLoading={false}
        userPlan="free"
        speakingMessageId={null}
        isSpeaking={false}
        onEdit={onEdit}
        onRegenerate={vi.fn()}
        onTextToSpeech={vi.fn()}
        onOpenCodeCanvas={vi.fn()}
      />
    </MemoryRouter>,
  );
  return { onEdit, ...utils };
}

describe("MessageBubble — inline user-message editing", () => {
  it("opens an editor pre-filled with the message text when Edit is clicked", () => {
    renderUserBubble();
    fireEvent.click(screen.getByText("Edit"));
    const editor = screen.getByLabelText("Edit your message") as HTMLTextAreaElement;
    expect(editor.value).toBe("hey");
    expect(document.activeElement).toBe(editor);
  });

  it("commits the new text through onEdit on Save and closes the editor", () => {
    const { onEdit } = renderUserBubble();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText("Edit your message"), {
      target: { value: "hey — actually, explain offline sync" },
    });
    fireEvent.click(screen.getByText("Save"));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(3, "hey — actually, explain offline sync");
    expect(screen.queryByLabelText("Edit your message")).toBeNull();
    // The parent owns message state; the mock leaves the original text.
    expect(screen.getByText("hey")).toBeTruthy();
  });

  it("saves on Enter, cancels on Escape, and Shift+Enter inserts a newline", () => {
    const { onEdit } = renderUserBubble();
    fireEvent.click(screen.getByText("Edit"));
    const editor = screen.getByLabelText("Edit your message") as HTMLTextAreaElement;

    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    expect(onEdit).not.toHaveBeenCalled();

    fireEvent.change(editor, { target: { value: "edited via Enter" } });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(3, "edited via Enter");

    // Re-open and discard with Escape.
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.keyDown(screen.getByLabelText("Edit your message"), { key: "Escape" });
    expect(screen.queryByLabelText("Edit your message")).toBeNull();
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("never fires onEdit for no-op saves (empty or unchanged text)", () => {
    const { onEdit } = renderUserBubble();
    fireEvent.click(screen.getByText("Edit"));

    // Unchanged text → Save disabled.
    const save = screen.getByText("Save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(onEdit).not.toHaveBeenCalled();

    // Cleared text → Save disabled.
    fireEvent.change(screen.getByLabelText("Edit your message"), { target: { value: "   " } });
    expect((screen.getByText("Save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(save);
    expect(onEdit).not.toHaveBeenCalled();

    // Escape still closes the editor.
    fireEvent.keyDown(screen.getByLabelText("Edit your message"), { key: "Escape" });
    expect(screen.queryByLabelText("Edit your message")).toBeNull();
  });

  it("hides the action row while the editor is open and restores it after cancel", () => {
    const { container } = renderUserBubble();
    expect(screen.getByText("Edit")).toBeTruthy();
    fireEvent.click(screen.getByText("Edit"));
    expect(container.querySelector(".opacity-100.sm\\:opacity-0")).toBeNull();
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(container.querySelector(".opacity-100.sm\\:opacity-0")).toBeTruthy();
  });
});
