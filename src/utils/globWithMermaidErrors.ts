import { glob } from "astro/loaders";

export function globWithMermaidErrors(options: Parameters<typeof glob>[0]) {
  const loader = glob(options);

  return {
    ...loader,
    async load(context: Parameters<typeof loader.load>[0]) {
      if (context.watcher) return loader.load(context);

      // Astro's glob loader logs Markdown render failures and stores an entry
      // without HTML. Abort before it stores an invalid diagram in the build cache.
      const logger = context.logger.fork(loader.name);
      logger.error = message => {
        if (
          message.startsWith("Error rendering ") &&
          message.includes("\nMermaid: ")
        ) {
          throw new Error(message);
        }
        context.logger.error(message);
      };

      await loader.load({ ...context, logger });
    },
  };
}
