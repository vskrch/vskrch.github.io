// Run in server/ after npm install: npm test. No real AI service is asked.
import { boot } from './boot.mjs';
import { contract } from './contract.mjs';

contract(boot);
