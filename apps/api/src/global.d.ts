// Node 18+ provides fetch globally — declare types for ts-node compatibility
declare function fetch(input: string | URL, init?: any): Promise<any>;
declare type RequestInit = any;
declare type Response = any;
