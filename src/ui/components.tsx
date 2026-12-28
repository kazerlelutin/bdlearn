import { A } from "@solidjs/router";
import { splitProps, type ComponentProps, type JSX, type ParentProps } from "solid-js";

export function Button(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>) {
  const [local, rest] = splitProps(props, ["class", "type"]);
  return <button {...rest} class={`button ${local.class ?? ""}`} type={local.type ?? "button"} />;
}

export function ButtonLink(props: ComponentProps<typeof A>) {
  const [local, rest] = splitProps(props, ["class"]);
  return <A {...rest} class={`button ${local.class ?? ""}`} />;
}

export function Field(props: ParentProps<{ label: string }>) {
  return <label class="field"><span>{props.label}</span>{props.children}</label>;
}

export function Panel(props: ParentProps<{ title: string }>) {
  return <section class="ui-panel"><h2>{props.title}</h2>{props.children}</section>;
}

export function Feedback(props: ParentProps<{ error?: boolean }>) {
  return <p class="feedback" classList={{ "feedback-error": props.error }} role={props.error ? "alert" : "status"}>{props.children}</p>;
}

export function ReadingNotice(props: ParentProps) {
  return <div class="notice" role="status" classList={{ "notice-visible": Boolean(props.children) }}>{props.children}</div>;
}

export function ConfirmDialog(props: ParentProps<{ label: string; triggerLabel?: string; title: string; form: string }>) {
  let dialog!: HTMLDialogElement;
  return (
    <>
      <Button aria-label={props.triggerLabel} onClick={() => dialog.showModal()}>{props.label}</Button>
      <dialog ref={dialog} aria-label={props.title}>
        <h3>{props.title}</h3>
        <p>{props.children}</p>
        <div class="actions">
          <Button autofocus onClick={() => dialog.close()}>Annuler</Button>
          <Button type="submit" form={props.form}>Confirmer</Button>
        </div>
      </dialog>
    </>
  );
}
