import { AppService } from './app.service';
export declare class AppController {
    private readonly appService;
    constructor(appService: AppService);
    getHello(): string;
    handlePaymentDeepLink(query: Record<string, string>): string;
}
