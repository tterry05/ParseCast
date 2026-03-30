type PurchasesPackage = {
  identifier: string;
};

type PurchasesOffering = {
  availablePackages: PurchasesPackage[];
};

interface CustomerInfo {
  entitlements: {
    active: Record<string, object>;
  };
}

interface PurchasesOfferings {
  current: PurchasesOffering | null;
}

let customerInfo: CustomerInfo = {
  entitlements: {
    active: {},
  },
};

let offerings: PurchasesOfferings = {
  current: {
    availablePackages: [],
  },
};

const purchases = {
  async configure(_config: { apiKey: string }): Promise<void> {
    return;
  },
  async getCustomerInfo(): Promise<CustomerInfo> {
    return customerInfo;
  },
  async getOfferings(): Promise<PurchasesOfferings> {
    return offerings;
  },
};

export default purchases;

export function __setCustomerInfo(next: CustomerInfo): void {
  customerInfo = next;
}

export function __setOfferings(next: PurchasesOfferings): void {
  offerings = next;
}

export function __resetPurchasesMock(): void {
  customerInfo = {
    entitlements: {
      active: {},
    },
  };
  offerings = {
    current: {
      availablePackages: [],
    },
  };
}
