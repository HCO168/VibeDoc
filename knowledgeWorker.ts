import { lang, tr, withLanguage } from "./i18n.ts";
import { Worker, parentPort, workerData } from "node:worker_threads";
import { searchKnowledge } from "./knowledge.ts";

if (parentPort && workerData?.task === "knowledge") {
  parentPort.postMessage(withLanguage(workerData.lang, () => searchKnowledge(...(workerData.args as Parameters<typeof searchKnowledge>))));
}

let active = 0;
export async function runSearch(args: Parameters<typeof searchKnowledge>) {
  if (active >= 2) throw new Error(tr("已有两项检索进行中，请稍后重试"));
  active++;
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { task: "knowledge", args, lang: lang() } });
      const timer = setTimeout(() => {
        reject(new Error(tr("检索超过 60 秒，请缩小范围")));
        void worker.terminate();
      }, 60000);
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", () => {
        clearTimeout(timer);
        reject(new Error(tr("检索线程退出")));
      });
    });
  } finally {
    active--;
  }
}
