'use strict';
const { z } = require('zod');

// A plugin exports this shape. valueMoving false means it can never move funds.
module.exports = {
  name: 'echo',
  description: 'Return the message it was given. Sample plugin.',
  inputSchema: z.object({ message: z.string().max(200) }),
  valueMoving: false,
  async execute(input, ctx) {
    ctx.logger.info({ msg: 'echo plugin called' });
    return { echoed: input.message, network: ctx.network };
  },
};
